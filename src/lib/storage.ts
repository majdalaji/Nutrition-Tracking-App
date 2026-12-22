/**
 * Repository / storage abstraction layer for MacroLens.
 *
 * UI components depend strictly on the asynchronous {@link NutritionRepository}
 * interface rather than calling `localStorage` directly. Out of the box,
 * {@link LocalStorageNutritionRepository} persists meals, daily macro goals,
 * and in-progress staged ingredients in the browser.
 *
 * ### Migrating to Supabase (or another backend)
 * 1. Implement `class SupabaseNutritionRepository implements NutritionRepository`.
 * 2. Map `saveMeal` / `getMealsByDate` / `deleteMeal` to `meals` and
 *    `meal_ingredients` tables with Row-Level Security (RLS) scoped to `auth.uid()`.
 * 3. Map `getDailyGoals` / `saveDailyGoals` to a `user_macro_goals` table.
 * 4. Replace the exported `nutritionStorage` singleton at the bottom of this file.
 *    No component signatures need to change because all methods are already `Promise`-based.
 */

import type { LoggedMeal, MacroGoals, MealIngredient } from "@/types/nutrition";

/** Sensible athletic baseline targets used before a user customizes goals. */
export const DEFAULT_MACRO_GOALS: MacroGoals = {
  calories: 2200,
  protein_g: 165,
  carbs_g: 230,
  fat_g: 68,
};

/** Versioned localStorage keys to allow future schema migrations cleanly. */
const STORAGE_KEYS = {
  meals: "macrolens:v1:meals",
  goals: "macrolens:v1:goals",
  draft: "macrolens:v1:draft",
} as const;

/**
 * Contract implemented by any persistence adapter backing MacroLens.
 * All methods return Promises so remote backends (e.g. Supabase) drop in seamlessly.
 */
export interface NutritionRepository {
  /** Retrieves meals for a specific local `YYYY-MM-DD` date key, newest first. */
  getMealsByDate(dateKey: string): Promise<LoggedMeal[]>;
  /** Retrieves all saved meals across every date, newest first. */
  getAllMeals(): Promise<LoggedMeal[]>;
  /** Persists a new meal (or updates an existing meal sharing the same `id`). */
  saveMeal(meal: LoggedMeal): Promise<LoggedMeal>;
  /** Deletes a meal by its unique `id`. */
  deleteMeal(mealId: string): Promise<void>;
  /** Loads the user's configured daily calorie and macro targets. */
  getDailyGoals(): Promise<MacroGoals>;
  /** Saves updated daily calorie and macro targets. */
  saveDailyGoals(goals: MacroGoals): Promise<MacroGoals>;
  /** Loads in-progress ingredients from the "Current Meal" staging list. */
  getDraftIngredients(): Promise<MealIngredient[]>;
  /** Persists in-progress ingredients so accidental refreshes do not lose work. */
  saveDraftIngredients(items: MealIngredient[]): Promise<void>;
  /** Empties the persisted "Current Meal" staging list. */
  clearDraftIngredients(): Promise<void>;
}

/**
 * Safely checks whether `window.localStorage` is available.
 * Protects Server Components and SSR renders from throwing `ReferenceError`.
 */
function canUseLocalStorage(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return typeof window.localStorage !== "undefined";
  } catch {
    return false;
  }
}

/**
 * Reads and parses a JSON key from `localStorage`, returning `fallback`
 * on SSR, missing values, or corrupted payloads.
 */
function readJson<T>(key: string, fallback: T): T {
  if (!canUseLocalStorage()) return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/**
 * Serializes and writes a JSON value to `localStorage`.
 * Swallows quota/privacy-mode errors gracefully so the UI stays responsive.
 */
function writeJson<T>(key: string, value: T): boolean {
  if (!canUseLocalStorage()) return false;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** Validates that a parsed value matches the shape of a positive/non-negative {@link MacroGoals}. */
function isValidGoals(value: unknown): value is MacroGoals {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.calories === "number" &&
    Number.isFinite(candidate.calories) &&
    candidate.calories >= 0 &&
    typeof candidate.protein_g === "number" &&
    Number.isFinite(candidate.protein_g) &&
    candidate.protein_g >= 0 &&
    typeof candidate.carbs_g === "number" &&
    Number.isFinite(candidate.carbs_g) &&
    candidate.carbs_g >= 0 &&
    typeof candidate.fat_g === "number" &&
    Number.isFinite(candidate.fat_g) &&
    candidate.fat_g >= 0
  );
}

/** Sorts meals in reverse chronological order (`createdAt` descending). */
function sortMealsNewestFirst(meals: LoggedMeal[]): LoggedMeal[] {
  return [...meals].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * Default browser-only implementation of {@link NutritionRepository}
 * backed by `window.localStorage`.
 */
export class LocalStorageNutritionRepository implements NutritionRepository {
  async getAllMeals(): Promise<LoggedMeal[]> {
    const parsed = readJson<unknown>(STORAGE_KEYS.meals, []);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed.filter(
      (item): item is LoggedMeal =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as LoggedMeal).id === "string" &&
        typeof (item as LoggedMeal).dateKey === "string" &&
        Array.isArray((item as LoggedMeal).ingredients)
    );
    return sortMealsNewestFirst(valid);
  }

  async getMealsByDate(dateKey: string): Promise<LoggedMeal[]> {
    const allMeals = await this.getAllMeals();
    return allMeals.filter((meal) => meal.dateKey === dateKey);
  }

  async saveMeal(meal: LoggedMeal): Promise<LoggedMeal> {
    const existing = await this.getAllMeals();
    const filtered = existing.filter((item) => item.id !== meal.id);
    const updated = sortMealsNewestFirst([meal, ...filtered]);
    writeJson(STORAGE_KEYS.meals, updated);
    return meal;
  }

  async deleteMeal(mealId: string): Promise<void> {
    const existing = await this.getAllMeals();
    const updated = existing.filter((item) => item.id !== mealId);
    writeJson(STORAGE_KEYS.meals, updated);
  }

  async getDailyGoals(): Promise<MacroGoals> {
    const parsed = readJson<unknown>(STORAGE_KEYS.goals, DEFAULT_MACRO_GOALS);
    return isValidGoals(parsed) ? parsed : { ...DEFAULT_MACRO_GOALS };
  }

  async saveDailyGoals(goals: MacroGoals): Promise<MacroGoals> {
    const sanitized: MacroGoals = {
      calories: Math.max(0, Math.round(goals.calories)),
      protein_g: Math.max(0, Math.round(goals.protein_g)),
      carbs_g: Math.max(0, Math.round(goals.carbs_g)),
      fat_g: Math.max(0, Math.round(goals.fat_g)),
    };
    writeJson(STORAGE_KEYS.goals, sanitized);
    return sanitized;
  }

  async getDraftIngredients(): Promise<MealIngredient[]> {
    const parsed = readJson<unknown>(STORAGE_KEYS.draft, []);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is MealIngredient =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as MealIngredient).id === "string" &&
        typeof (item as MealIngredient).name === "string" &&
        Boolean((item as MealIngredient).per100g)
    );
  }

  async saveDraftIngredients(items: MealIngredient[]): Promise<void> {
    writeJson(STORAGE_KEYS.draft, items);
  }

  async clearDraftIngredients(): Promise<void> {
    if (!canUseLocalStorage()) return;
    try {
      window.localStorage.removeItem(STORAGE_KEYS.draft);
    } catch {
      // Ignore storage access errors in restricted browsing modes.
    }
  }
}

/**
 * Default repository singleton imported by client components.
 * Swap this instance for a Supabase implementation when adding cloud sync.
 */
export const nutritionStorage: NutritionRepository =
  new LocalStorageNutritionRepository();
