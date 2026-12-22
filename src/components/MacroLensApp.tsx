"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  LayoutDashboard,
  Leaf,
  LogOut,
  PlusCircle,
  X,
} from "lucide-react";

import { DailyDashboard } from "@/components/DailyDashboard";
import { GoalsModal } from "@/components/GoalsModal";
import { LoggedMealsList } from "@/components/LoggedMealsList";
import { MealBuilder, type BuilderMethod } from "@/components/MealBuilder";
import {
  cloneIngredientsForStaging,
  computeDailySummary,
  generateId,
  getLocalDateKey,
  shiftDateKey,
  sumMacros,
  updateIngredientGramsPerPiece,
  updateIngredientQuantity,
  updateIngredientUnit,
} from "@/lib/nutrition";
import { DEFAULT_MACRO_GOALS, nutritionStorage } from "@/lib/storage";
import { createClient } from "@/lib/supabase/client";
import type {
  IngredientUnit,
  LoggedMeal,
  MacroGoals,
  MealIngredient,
} from "@/types/nutrition";

/** Props for {@link MacroLensApp}. */
export interface MacroLensAppProps {
  /** Authenticated Supabase user UUID (used for user-scoped draft keys). */
  userId: string;
  /** Authenticated user email displayed in the top bar. */
  userEmail: string;
}

/** Active top-level view tab. */
type AppView = "today" | "builder";

/** Returns a sensible default meal label based on current local hour. */
function inferDefaultMealName(): string {
  const hour = new Date().getHours();
  if (hour < 11) return "Breakfast";
  if (hour < 15) return "Lunch";
  if (hour < 21) return "Dinner";
  return "Snack";
}

/** Extracts a user-friendly error message from an unknown thrown value. */
function toErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return fallback;
}

/**
 * Root authenticated client shell for MacroLens.
 *
 * Hydrates goals, per-date meal logs, and Saved / Recent meal history from
 * Supabase PostgreSQL (`public.user_goals` and `public.meals`), manages
 * unified dual-unit (`g` / `pcs`) staging state, handles sign-out, and
 * surfaces clear error banners on any cloud sync failure.
 */
export function MacroLensApp({ userId, userEmail }: MacroLensAppProps) {
  const isSigningOutRef = useRef(false);

  const [hydrated, setHydrated] = useState(false);
  const [activeView, setActiveView] = useState<AppView>("today");
  const [builderInitialMethod, setBuilderInitialMethod] =
    useState<BuilderMethod>("barcode");
  const [builderMountKey, setBuilderMountKey] = useState(0);

  const [todayKey, setTodayKey] = useState<string>("");
  const [dateKey, setDateKey] = useState<string>("");

  const [mealsForDate, setMealsForDate] = useState<LoggedMeal[]>([]);
  const [recentMeals, setRecentMeals] = useState<LoggedMeal[]>([]);
  const [goals, setGoals] = useState<MacroGoals>(DEFAULT_MACRO_GOALS);
  const [stagedItems, setStagedItems] = useState<MealIngredient[]>([]);
  const [mealName, setMealName] = useState<string>("Lunch");

  const [isLoadingDate, setIsLoadingDate] = useState(false);
  const [isSavingMeal, setIsSavingMeal] = useState(false);
  const [loggingMealId, setLoggingMealId] = useState<string | null>(null);
  const [deletingMealId, setDeletingMealId] = useState<string | null>(null);
  const [isGoalsOpen, setIsGoalsOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Listen for auth session sign-outs across tabs and redirect cleanly.
  useEffect(() => {
    const supabase = createClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT" && !isSigningOutRef.current) {
        window.location.assign("/login");
      }
    });
    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // Initial hydration from Supabase (goals, today's meals, recent meals) + local draft.
  useEffect(() => {
    let active = true;
    const hydrate = async () => {
      const localToday = getLocalDateKey();
      setTodayKey(localToday);
      setDateKey(localToday);
      setMealName(inferDefaultMealName());

      const [goalsRes, todayMealsRes, recentRes, draftRes] =
        await Promise.allSettled([
          nutritionStorage.getDailyGoals(),
          nutritionStorage.getMealsByDate(localToday),
          nutritionStorage.getRecentMeals(50),
          nutritionStorage.getDraftIngredients(userId),
        ]);

      if (!active) return;

      const errors: string[] = [];

      if (goalsRes.status === "fulfilled") {
        setGoals(goalsRes.value);
      } else {
        errors.push(
          toErrorMessage(goalsRes.reason, "Failed to load daily goals.")
        );
      }

      if (todayMealsRes.status === "fulfilled") {
        setMealsForDate(todayMealsRes.value);
      } else {
        errors.push(
          toErrorMessage(todayMealsRes.reason, "Failed to load today's meals.")
        );
      }

      if (recentRes.status === "fulfilled") {
        setRecentMeals(recentRes.value);
      } else {
        errors.push(
          toErrorMessage(recentRes.reason, "Failed to load recent meals.")
        );
      }

      if (draftRes.status === "fulfilled") {
        setStagedItems(draftRes.value);
      }

      if (errors.length > 0) {
        setSyncError(errors[0]);
      }

      setHydrated(true);
    };

    void hydrate();
    return () => {
      active = false;
    };
  }, [userId]);

  // Re-query meals from Supabase whenever the user picks a different date.
  useEffect(() => {
    if (!hydrated || !dateKey) return;
    let active = true;

    const loadDateMeals = async () => {
      setIsLoadingDate(true);
      try {
        const loaded = await nutritionStorage.getMealsByDate(dateKey);
        if (!active) return;
        setMealsForDate(loaded);
      } catch (error) {
        if (!active) return;
        setSyncError(
          toErrorMessage(error, `Could not load meals for ${dateKey}.`)
        );
      } finally {
        if (active) setIsLoadingDate(false);
      }
    };

    void loadDateMeals();
    return () => {
      active = false;
    };
  }, [hydrated, dateKey]);

  // Auto-dismiss transient toast confirmations.
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const showToast = (message: string) => {
    setToast(message);
  };

  const openBuilder = (method: BuilderMethod = "barcode") => {
    setBuilderInitialMethod(method);
    setBuilderMountKey((prev) => prev + 1);
    setActiveView("builder");
  };

  const summary = useMemo(
    () => computeDailySummary(mealsForDate, goals),
    [mealsForDate, goals]
  );

  const handleSelectDate = (nextDateKey: string) => {
    const clamped = todayKey && nextDateKey > todayKey ? todayKey : nextDateKey;
    setDateKey(clamped);
  };

  const handleShiftDate = (delta: number) => {
    setDateKey((prev) => {
      const shifted = shiftDateKey(prev, delta);
      if (todayKey && shifted > todayKey) return todayKey;
      return shifted;
    });
  };

  const handleAddIngredients = (incoming: MealIngredient[]) => {
    setStagedItems((prev) => {
      const next = [...prev, ...incoming];
      void nutritionStorage.saveDraftIngredients(next, userId);
      return next;
    });
    if (incoming.length === 1) {
      showToast(`Added ${incoming[0].name} to Current Meal.`);
    }
  };

  const handleUpdateStagedQuantity = (id: string, quantity: number) => {
    setStagedItems((prev) => {
      const next = prev.map((item) =>
        item.id === id ? updateIngredientQuantity(item, quantity) : item
      );
      void nutritionStorage.saveDraftIngredients(next, userId);
      return next;
    });
  };

  const handleUpdateStagedUnit = (id: string, unit: IngredientUnit) => {
    setStagedItems((prev) => {
      const next = prev.map((item) =>
        item.id === id ? updateIngredientUnit(item, unit) : item
      );
      void nutritionStorage.saveDraftIngredients(next, userId);
      return next;
    });
  };

  const handleUpdateStagedGramsPerPiece = (
    id: string,
    gramsPerPiece: number
  ) => {
    setStagedItems((prev) => {
      const next = prev.map((item) =>
        item.id === id
          ? updateIngredientGramsPerPiece(item, gramsPerPiece)
          : item
      );
      void nutritionStorage.saveDraftIngredients(next, userId);
      return next;
    });
  };

  const handleRemoveStagedItem = (id: string) => {
    setStagedItems((prev) => {
      const next = prev.filter((item) => item.id !== id);
      void nutritionStorage.saveDraftIngredients(next, userId);
      return next;
    });
  };

  const handleClearStaged = () => {
    setStagedItems([]);
    void nutritionStorage.clearDraftIngredients(userId);
  };

  const handleSaveMeal = async () => {
    if (stagedItems.length === 0 || isSavingMeal) return;

    setSyncError(null);
    setIsSavingMeal(true);

    const finalName = mealName.trim() || inferDefaultMealName();
    const newMeal: LoggedMeal = {
      id: generateId(),
      name: finalName,
      dateKey,
      createdAt: new Date().toISOString(),
      ingredients: stagedItems,
      totals: sumMacros(stagedItems),
    };

    try {
      const saved = await nutritionStorage.saveMeal(newMeal);
      setMealsForDate((prev) =>
        saved.dateKey === dateKey ? [saved, ...prev] : prev
      );
      setRecentMeals((prev) => [
        saved,
        ...prev.filter((item) => item.id !== saved.id),
      ].slice(0, 50));
      setStagedItems([]);
      void nutritionStorage.clearDraftIngredients(userId);
      setMealName(inferDefaultMealName());
      setActiveView("today");
      showToast(
        `Saved "${saved.name}" (${saved.totals.calories.toLocaleString()} kcal).`
      );
    } catch (error) {
      setSyncError(
        toErrorMessage(error, "Could not save your meal to Supabase.")
      );
    } finally {
      setIsSavingMeal(false);
    }
  };

  const handleLogMealAgain = async (sourceMeal: LoggedMeal) => {
    if (loggingMealId !== null) return;

    setSyncError(null);
    setLoggingMealId(sourceMeal.id);

    const clonedIngredients = cloneIngredientsForStaging(sourceMeal.ingredients);
    const clonedMeal: LoggedMeal = {
      id: generateId(),
      name: sourceMeal.name,
      dateKey,
      createdAt: new Date().toISOString(),
      ingredients: clonedIngredients,
      totals: sumMacros(clonedIngredients),
    };

    try {
      const saved = await nutritionStorage.saveMeal(clonedMeal);
      setMealsForDate((prev) =>
        saved.dateKey === dateKey ? [saved, ...prev] : prev
      );
      setRecentMeals((prev) => [
        saved,
        ...prev.filter((item) => item.id !== saved.id),
      ].slice(0, 50));
      setActiveView("today");
      showToast(
        `Logged "${saved.name}" again (${saved.totals.calories.toLocaleString()} kcal).`
      );
    } catch (error) {
      setSyncError(
        toErrorMessage(error, "Could not re-log that meal right now.")
      );
    } finally {
      setLoggingMealId(null);
    }
  };

  const handleLoadMealToEdit = (sourceMeal: LoggedMeal) => {
    const clonedIngredients = cloneIngredientsForStaging(sourceMeal.ingredients);
    setStagedItems(clonedIngredients);
    void nutritionStorage.saveDraftIngredients(clonedIngredients, userId);
    setMealName(sourceMeal.name);
    setActiveView("builder");
    showToast(
      `Loaded "${sourceMeal.name}" into Current Meal. Edit quantities and save.`
    );
  };

  const handleDeleteMeal = async (mealId: string) => {
    if (deletingMealId !== null) return;

    setSyncError(null);
    setDeletingMealId(mealId);

    try {
      await nutritionStorage.deleteMeal(mealId);
      setMealsForDate((prev) => prev.filter((meal) => meal.id !== mealId));
      setRecentMeals((prev) => prev.filter((meal) => meal.id !== mealId));
      showToast("Meal deleted.");
    } catch (error) {
      setSyncError(
        toErrorMessage(error, "Could not delete meal from Supabase.")
      );
    } finally {
      setDeletingMealId(null);
    }
  };

  const handleSaveGoals = async (nextGoals: MacroGoals) => {
    setSyncError(null);
    try {
      const saved = await nutritionStorage.saveDailyGoals(nextGoals);
      setGoals(saved);
      showToast("Daily macro goals updated.");
    } catch (error) {
      setSyncError(
        toErrorMessage(error, "Could not save your daily goals.")
      );
    }
  };

  const handleSignOut = async () => {
    if (isSigningOutRef.current) return;
    isSigningOutRef.current = true;
    setIsSigningOut(true);

    try {
      await nutritionStorage.clearDraftIngredients(userId);
    } catch {
      // Non-fatal: continue signing out even if localStorage is blocked.
    }

    try {
      const supabase = createClient();
      const timeout = new Promise<void>((resolve) => {
        window.setTimeout(resolve, 2500);
      });
      // Bound client-side signOut so browser locks or stalled tabs cannot hang the UI.
      await Promise.race([
        supabase.auth.signOut({ scope: "local" }),
        timeout,
      ]);
    } catch {
      // Server route below guarantees auth cookies are cleared.
    }

    try {
      await fetch("/auth/signout", {
        method: "POST",
        credentials: "same-origin",
        signal: AbortSignal.timeout(3500),
      });
    } catch {
      // Always proceed to /login so stale authenticated state cannot persist in the UI.
    }

    window.location.assign("/login");
  };

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      {/* Top App Bar */}
      <header className="sticky top-0 z-30 border-b border-border bg-canvas/90 backdrop-blur-md">
        <div className="mx-auto flex h-15 w-full max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <button
            id="brand-home-btn"
            type="button"
            onClick={() => setActiveView("today")}
            className="flex shrink-0 items-center gap-2.5 text-left"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald text-white shadow-sm">
              <Leaf className="h-4 w-4" />
            </span>
            <span className="leading-tight">
              <span className="block text-sm font-extrabold tracking-tight text-ink sm:text-base">
                MacroLens
              </span>
              <span className="hidden text-[11px] font-medium text-ink-muted sm:block">
                Hybrid Barcode & AI Tracker
              </span>
            </span>
          </button>

          {/* Desktop Navigation Pills */}
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-1 rounded-full border border-border bg-surface p-1 sm:flex"
          >
            <button
              id="nav-desktop-today"
              type="button"
              onClick={() => setActiveView("today")}
              className={`inline-flex h-8 items-center gap-1.5 rounded-full px-4 text-xs font-bold transition ${
                activeView === "today"
                  ? "bg-ink text-white"
                  : "text-ink-secondary hover:text-ink"
              }`}
            >
              <LayoutDashboard className="h-3.5 w-3.5" />
              Dashboard
            </button>
            <button
              id="nav-desktop-builder"
              type="button"
              onClick={() => openBuilder("barcode")}
              className={`inline-flex h-8 items-center gap-1.5 rounded-full px-4 text-xs font-bold transition ${
                activeView === "builder"
                  ? "bg-emerald text-white"
                  : "text-ink-secondary hover:text-ink"
              }`}
            >
              <PlusCircle className="h-3.5 w-3.5" />
              Build a Meal
              {stagedItems.length > 0 && (
                <span
                  className={`ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-mono text-[10px] font-bold ${
                    activeView === "builder"
                      ? "bg-white text-emerald"
                      : "bg-emerald-soft text-emerald"
                  }`}
                >
                  {stagedItems.length}
                </span>
              )}
            </button>
          </nav>

          {/* Account Pill & Sign Out */}
          <div className="flex min-w-0 items-center gap-2">
            {userEmail && (
              <span
                title={userEmail}
                className="hidden max-w-[160px] truncate rounded-full bg-surface-muted px-3 py-1.5 text-[11px] font-semibold text-ink-secondary md:inline-block"
              >
                {userEmail}
              </span>
            )}
            <button
              id="header-signout-btn"
              type="button"
              disabled={isSigningOut}
              onClick={() => void handleSignOut()}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-semibold text-ink-secondary transition hover:border-border-strong hover:text-ink active:scale-95 disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{isSigningOut ? "Signing out…" : "Sign out"}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-28 pt-5 sm:px-6 sm:pb-12 sm:pt-7">
        {/* Global Supabase Sync Error Banner */}
        {syncError && (
          <div
            role="alert"
            className="animate-enter mb-4 flex items-start gap-2.5 rounded-2xl border border-danger/20 bg-danger-soft px-4 py-3 text-xs font-medium leading-relaxed text-danger"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1">{syncError}</span>
            <button
              type="button"
              aria-label="Dismiss error"
              onClick={() => setSyncError(null)}
              className="rounded-full p-0.5 hover:bg-danger/10"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {!hydrated ? (
          <div className="space-y-4">
            <div className="h-10 w-44 animate-pulse rounded-xl bg-surface-muted" />
            <div className="h-44 w-full animate-pulse rounded-2xl bg-surface" />
            <div className="h-28 w-full animate-pulse rounded-2xl bg-surface" />
          </div>
        ) : activeView === "today" ? (
          <div className="space-y-6">
            <DailyDashboard
              dateKey={dateKey}
              todayKey={todayKey}
              isToday={dateKey === todayKey}
              summary={summary}
              mealCount={mealsForDate.length}
              isLoadingDate={isLoadingDate}
              onShiftDate={handleShiftDate}
              onSelectDate={handleSelectDate}
              onJumpToday={() => setDateKey(todayKey)}
              onEditGoals={() => setIsGoalsOpen(true)}
              onStartMeal={() => openBuilder("barcode")}
              onOpenRecentMeals={() => openBuilder("recent")}
            />
            <LoggedMealsList
              meals={mealsForDate}
              deletingMealId={deletingMealId}
              onDeleteMeal={(mealId) => void handleDeleteMeal(mealId)}
              onStartMeal={() => openBuilder("barcode")}
            />
          </div>
        ) : (
          <MealBuilder
            key={builderMountKey}
            dateKey={dateKey}
            isToday={dateKey === todayKey}
            initialMethod={builderInitialMethod}
            mealName={mealName}
            onChangeMealName={setMealName}
            stagedItems={stagedItems}
            recentMeals={recentMeals}
            isSavingMeal={isSavingMeal}
            loggingMealId={loggingMealId}
            onAddIngredients={handleAddIngredients}
            onUpdateQuantity={handleUpdateStagedQuantity}
            onUpdateUnit={handleUpdateStagedUnit}
            onUpdateGramsPerPiece={handleUpdateStagedGramsPerPiece}
            onRemoveItem={handleRemoveStagedItem}
            onClearAll={handleClearStaged}
            onSaveMeal={() => void handleSaveMeal()}
            onLogMealAgain={(meal) => void handleLogMealAgain(meal)}
            onLoadMealToEdit={handleLoadMealToEdit}
            onBackToToday={() => setActiveView("today")}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 px-4 pt-2 backdrop-blur-md sm:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-2 gap-2">
          <button
            id="nav-mobile-today"
            type="button"
            onClick={() => setActiveView("today")}
            className={`flex h-12 items-center justify-center gap-2 rounded-xl text-xs font-bold transition ${
              activeView === "today"
                ? "bg-ink text-white"
                : "text-ink-secondary hover:bg-surface-muted"
            }`}
          >
            <LayoutDashboard className="h-4 w-4" />
            Dashboard
          </button>
          <button
            id="nav-mobile-builder"
            type="button"
            onClick={() => openBuilder("barcode")}
            className={`relative flex h-12 items-center justify-center gap-2 rounded-xl text-xs font-bold transition ${
              activeView === "builder"
                ? "bg-emerald text-white"
                : "text-ink-secondary hover:bg-surface-muted"
            }`}
          >
            <PlusCircle className="h-4 w-4" />
            Build Meal
            {stagedItems.length > 0 && (
              <span
                className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 font-mono text-[10px] font-bold ${
                  activeView === "builder"
                    ? "bg-white text-emerald"
                    : "bg-emerald text-white"
                }`}
              >
                {stagedItems.length}
              </span>
            )}
          </button>
        </div>
      </nav>

      {/* Goals Customization Modal */}
      <GoalsModal
        isOpen={isGoalsOpen}
        goals={goals}
        onClose={() => setIsGoalsOpen(false)}
        onSave={(nextGoals) => void handleSaveGoals(nextGoals)}
      />

      {/* Ephemeral Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="animate-enter fixed left-1/2 top-[4.5rem] z-40 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2 rounded-full bg-ink px-4 py-2.5 text-xs font-semibold text-white shadow-[var(--shadow-elevated)] sm:bottom-6 sm:top-auto sm:text-sm"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" />
          <span className="truncate">{toast}</span>
        </div>
      )}
    </div>
  );
}
