/**
 * Repository / storage abstraction layer for MacroLens.
 *
 * UI components depend strictly on the asynchronous {@link NutritionRepository}
 * interface. {@link SupabaseNutritionRepository} persists finalized meals and
 * daily macro targets in Supabase PostgreSQL (`public.meals` and
 * `public.user_goals`) protected by Row Level Security (RLS), while keeping
 * unsaved in-progress "Current Meal" staging tray drafts in user-scoped
 * `localStorage` so accidental refreshes never lose work.
 */

import {
  normalizeMealIngredient,
  roundCalories,
  roundMacro,
  toNonNegativeFinite,
} from "@/lib/nutrition";
import { createClient } from "@/lib/supabase/client";
import type { LoggedMeal, MacroGoals, MealIngredient } from "@/types/nutrition";

/** Sensible athletic baseline targets used before a user saves custom goals. */
export const DEFAULT_MACRO_GOALS: MacroGoals = {
  calories: 2200,
  protein_g: 165,
  carbs_g: 230,
  fat_g: 68,
};

/** Prefix for user-scoped ephemeral staging-tray drafts in `localStorage`. */
const DRAFT_STORAGE_PREFIX = "macrolens:v2:draft:";

/** Database row shape returned from `public.user_goals`. */
interface UserGoalsRow {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

/** Database row shape returned from `public.meals`. */
interface MealRow {
  id: string;
  meal_name: string;
  logged_date: string;
  items: unknown;
  total_calories: number | string;
  total_protein_g: number | string;
  total_carbs_g: number | string;
  total_fat_g: number | string;
  created_at: string;
}

/** Minimal shape of PostgREST / Supabase errors for user-friendly messaging. */
interface SupabaseLikeError {
  code?: string;
  message?: string;
}

/**
 * Contract implemented by any persistence adapter backing MacroLens.
 */
export interface NutritionRepository {
  /** Retrieves meals for a specific local `YYYY-MM-DD` date key, newest first. */
  getMealsByDate(dateKey: string): Promise<LoggedMeal[]>;
  /** Retrieves the most recently logged meals across all dates (for Saved / Recent picker). */
  getRecentMeals(limit?: number): Promise<LoggedMeal[]>;
  /** Retrieves saved meals across every date (bounded), newest first. */
  getAllMeals(): Promise<LoggedMeal[]>;
  /** Persists a new meal (or updates an existing meal sharing the same `id`). */
  saveMeal(meal: LoggedMeal): Promise<LoggedMeal>;
  /** Deletes a meal by its unique UUID `id`. */
  deleteMeal(mealId: string): Promise<void>;
  /** Loads the authenticated user's daily calorie and macro targets. */
  getDailyGoals(): Promise<MacroGoals>;
  /** Upserts updated daily calorie and macro targets for the authenticated user. */
  saveDailyGoals(goals: MacroGoals): Promise<MacroGoals>;
  /** Loads unsaved in-progress ingredients from the "Current Meal" staging list. */
  getDraftIngredients(userId?: string): Promise<MealIngredient[]>;
  /** Saves unsaved in-progress ingredients so refreshes do not lose work. */
  saveDraftIngredients(items: MealIngredient[], userId?: string): Promise<void>;
  /** Empties the persisted "Current Meal" staging list draft. */
  clearDraftIngredients(userId?: string): Promise<void>;
}

/** Builds the user-scoped `localStorage` key for ephemeral staging drafts. */
function getDraftKey(userId?: string): string {
  return `${DRAFT_STORAGE_PREFIX}${userId || "anon"}`;
}

/** Safely checks whether `window.localStorage` is available in this runtime. */
function canUseLocalStorage(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return typeof window.localStorage !== "undefined";
  } catch {
    return false;
  }
}

/** Formats Supabase / Postgres errors into clear, actionable messages. */
function formatSupabaseError(error: SupabaseLikeError, fallback: string): Error {
  if (error.code === "42P01" || error.code === "PGRST205") {
    return new Error(
      "Database tables are not set up yet. Run supabase/schema.sql in your Supabase SQL Editor."
    );
  }
  if (error.code === "42501") {
    const detail = error.message?.trim();
    const isRlsPolicyError = detail?.toLowerCase().includes("row-level security");

    if (isRlsPolicyError) {
      return new Error(
        `Permission denied by Row Level Security (${detail}). Please sign in again and verify supabase/schema.sql policies.`
      );
    }

    return new Error(
      `Database role lacks table privileges${detail ? ` (${detail})` : ""}. Re-run supabase/schema.sql in your Supabase SQL Editor to apply the GRANT statements for authenticated users.`
    );
  }
  if (error.code === "PGRST301" || error.message?.toLowerCase().includes("jwt")) {
    return new Error("Your session has expired. Please sign in again.");
  }
  return new Error(error.message || fallback);
}

/** Converts a `public.meals` row into the UI {@link LoggedMeal} domain model. */
function mapMealRowToLoggedMeal(row: MealRow): LoggedMeal {
  const rawItems = Array.isArray(row.items) ? row.items : [];
  const ingredients = rawItems
    .map((entry) => normalizeMealIngredient(entry))
    .filter((item): item is MealIngredient => item !== null);

  return {
    id: row.id,
    name: row.meal_name,
    dateKey: row.logged_date,
    createdAt: row.created_at,
    ingredients,
    totals: {
      calories: roundCalories(toNonNegativeFinite(Number(row.total_calories))),
      protein_g: roundMacro(toNonNegativeFinite(Number(row.total_protein_g))),
      carbs_g: roundMacro(toNonNegativeFinite(Number(row.total_carbs_g))),
      fat_g: roundMacro(toNonNegativeFinite(Number(row.total_fat_g))),
    },
  };
}

/** Shared column projection for `public.meals` reads. */
const MEAL_SELECT_COLUMNS =
  "id, meal_name, logged_date, items, total_calories, total_protein_g, total_carbs_g, total_fat_g, created_at";

/**
 * Cloud-backed implementation of {@link NutritionRepository} powered by
 * Supabase PostgreSQL (`public.meals` and `public.user_goals`) with RLS.
 */
export class SupabaseNutritionRepository implements NutritionRepository {
  /** Ensures an authenticated user session is present and returns its user ID. */
  private async requireUserId(): Promise<string> {
    const supabase = createClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) {
      throw new Error("You must be signed in to sync meals with Supabase.");
    }
    return user.id;
  }

  async getMealsByDate(dateKey: string): Promise<LoggedMeal[]> {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("meals")
      .select(MEAL_SELECT_COLUMNS)
      .eq("logged_date", dateKey)
      .order("created_at", { ascending: false });

    if (error) {
      throw formatSupabaseError(error, "Could not load meals for this date.");
    }

    return ((data ?? []) as MealRow[]).map(mapMealRowToLoggedMeal);
  }

  async getRecentMeals(limit = 50): Promise<LoggedMeal[]> {
    const supabase = createClient();
    const safeLimit = Math.max(1, Math.min(200, Math.round(limit)));
    const { data, error } = await supabase
      .from("meals")
      .select(MEAL_SELECT_COLUMNS)
      .order("created_at", { ascending: false })
      .limit(safeLimit);

    if (error) {
      throw formatSupabaseError(error, "Could not load recent meals.");
    }

    return ((data ?? []) as MealRow[]).map(mapMealRowToLoggedMeal);
  }

  async getAllMeals(): Promise<LoggedMeal[]> {
    return this.getRecentMeals(200);
  }

  async saveMeal(meal: LoggedMeal): Promise<LoggedMeal> {
    const userId = await this.requireUserId();
    const supabase = createClient();

    const payload = {
      id: meal.id,
      user_id: userId,
      meal_name: meal.name.trim() || "Meal",
      logged_date: meal.dateKey,
      items: meal.ingredients,
      total_calories: roundCalories(meal.totals.calories),
      total_protein_g: roundMacro(meal.totals.protein_g),
      total_carbs_g: roundMacro(meal.totals.carbs_g),
      total_fat_g: roundMacro(meal.totals.fat_g),
      created_at: meal.createdAt,
    };

    const { data, error } = await supabase
      .from("meals")
      .upsert(payload, { onConflict: "id" })
      .select(MEAL_SELECT_COLUMNS)
      .single();

    if (error) {
      throw formatSupabaseError(error, "Could not save meal to Supabase.");
    }

    return mapMealRowToLoggedMeal(data as MealRow);
  }

  async deleteMeal(mealId: string): Promise<void> {
    const supabase = createClient();
    const { error } = await supabase.from("meals").delete().eq("id", mealId);

    if (error) {
      throw formatSupabaseError(error, "Could not delete meal from Supabase.");
    }
  }

  async getDailyGoals(): Promise<MacroGoals> {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("user_goals")
      .select("calories, protein_g, carbs_g, fat_g")
      .maybeSingle();

    if (error) {
      throw formatSupabaseError(error, "Could not load your daily goals.");
    }

    if (!data) {
      return { ...DEFAULT_MACRO_GOALS };
    }

    const row = data as UserGoalsRow;
    return {
      calories: Math.max(0, Math.round(Number(row.calories) || 0)),
      protein_g: Math.max(0, Math.round(Number(row.protein_g) || 0)),
      carbs_g: Math.max(0, Math.round(Number(row.carbs_g) || 0)),
      fat_g: Math.max(0, Math.round(Number(row.fat_g) || 0)),
    };
  }

  async saveDailyGoals(goals: MacroGoals): Promise<MacroGoals> {
    const userId = await this.requireUserId();
    const supabase = createClient();

    const sanitized: MacroGoals = {
      calories: Math.max(0, Math.round(toNonNegativeFinite(goals.calories))),
      protein_g: Math.max(0, Math.round(toNonNegativeFinite(goals.protein_g))),
      carbs_g: Math.max(0, Math.round(toNonNegativeFinite(goals.carbs_g))),
      fat_g: Math.max(0, Math.round(toNonNegativeFinite(goals.fat_g))),
    };

    const { error } = await supabase.from("user_goals").upsert(
      {
        user_id: userId,
        calories: sanitized.calories,
        protein_g: sanitized.protein_g,
        carbs_g: sanitized.carbs_g,
        fat_g: sanitized.fat_g,
      },
      { onConflict: "user_id" }
    );

    if (error) {
      throw formatSupabaseError(error, "Could not save your daily goals.");
    }

    return sanitized;
  }

  async getDraftIngredients(userId?: string): Promise<MealIngredient[]> {
    if (!canUseLocalStorage()) return [];
    try {
      const raw = window.localStorage.getItem(getDraftKey(userId));
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return [];
      return parsed
        .map((entry) => normalizeMealIngredient(entry))
        .filter((item): item is MealIngredient => item !== null);
    } catch {
      return [];
    }
  }

  async saveDraftIngredients(
    items: MealIngredient[],
    userId?: string
  ): Promise<void> {
    if (!canUseLocalStorage()) return;
    try {
      window.localStorage.setItem(getDraftKey(userId), JSON.stringify(items));
    } catch {
      // Ignore quota or privacy-mode storage errors for ephemeral drafts.
    }
  }

  async clearDraftIngredients(userId?: string): Promise<void> {
    if (!canUseLocalStorage()) return;
    try {
      window.localStorage.removeItem(getDraftKey(userId));
    } catch {
      // Ignore storage access errors in restricted browsing modes.
    }
  }
}

/**
 * Default repository singleton backed by Supabase PostgreSQL.
 */
export const nutritionStorage: NutritionRepository =
  new SupabaseNutritionRepository();
