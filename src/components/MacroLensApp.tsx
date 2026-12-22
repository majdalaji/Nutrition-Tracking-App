"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, LayoutDashboard, Leaf, PlusCircle } from "lucide-react";

import { DailyDashboard } from "@/components/DailyDashboard";
import { GoalsModal } from "@/components/GoalsModal";
import { LoggedMealsList } from "@/components/LoggedMealsList";
import { MealBuilder } from "@/components/MealBuilder";
import {
  computeDailySummary,
  generateId,
  getLocalDateKey,
  shiftDateKey,
  sumMacros,
  updateIngredientGrams,
} from "@/lib/nutrition";
import { DEFAULT_MACRO_GOALS, nutritionStorage } from "@/lib/storage";
import type { LoggedMeal, MacroGoals, MealIngredient } from "@/types/nutrition";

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

/**
 * Root client shell for MacroLens.
 *
 * Manages repository hydration (`nutritionStorage`), daily date navigation,
 * unified staging state, modal dialogs, and ephemeral toast feedback while
 * remaining 100% responsive across mobile bottom-tab and desktop top-bar layouts.
 */
export function MacroLensApp() {
  const [hydrated, setHydrated] = useState(false);
  const [activeView, setActiveView] = useState<AppView>("today");
  const [todayKey, setTodayKey] = useState<string>("");
  const [dateKey, setDateKey] = useState<string>("");

  const [meals, setMeals] = useState<LoggedMeal[]>([]);
  const [goals, setGoals] = useState<MacroGoals>(DEFAULT_MACRO_GOALS);
  const [stagedItems, setStagedItems] = useState<MealIngredient[]>([]);
  const [mealName, setMealName] = useState<string>("Lunch");
  const [isGoalsOpen, setIsGoalsOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Hydrate initial state and local calendar date after mount
  // (avoids SSR timezone mismatch and satisfies Next.js 16 prerendering).
  useEffect(() => {
    let active = true;
    const hydrate = async () => {
      const localToday = getLocalDateKey();
      const [loadedMeals, loadedGoals, loadedDraft] = await Promise.all([
        nutritionStorage.getAllMeals(),
        nutritionStorage.getDailyGoals(),
        nutritionStorage.getDraftIngredients(),
      ]);
      if (!active) return;
      setTodayKey(localToday);
      setDateKey(localToday);
      setMeals(loadedMeals);
      setGoals(loadedGoals);
      setStagedItems(loadedDraft);
      setMealName(inferDefaultMealName());
      setHydrated(true);
    };
    void hydrate();
    return () => {
      active = false;
    };
  }, []);

  // Auto-dismiss transient toast confirmations.
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const showToast = (message: string) => {
    setToast(message);
  };

  const mealsForDate = useMemo(
    () => meals.filter((meal) => meal.dateKey === dateKey),
    [meals, dateKey]
  );

  const summary = useMemo(
    () => computeDailySummary(mealsForDate, goals),
    [mealsForDate, goals]
  );

  const handleAddIngredients = (incoming: MealIngredient[]) => {
    setStagedItems((prev) => {
      const next = [...prev, ...incoming];
      void nutritionStorage.saveDraftIngredients(next);
      return next;
    });
    if (incoming.length === 1) {
      showToast(`Added ${incoming[0].name} to Current Meal.`);
    }
  };

  const handleUpdateStagedGrams = (id: string, grams: number) => {
    setStagedItems((prev) => {
      const next = prev.map((item) =>
        item.id === id ? updateIngredientGrams(item, grams) : item
      );
      void nutritionStorage.saveDraftIngredients(next);
      return next;
    });
  };

  const handleRemoveStagedItem = (id: string) => {
    setStagedItems((prev) => {
      const next = prev.filter((item) => item.id !== id);
      void nutritionStorage.saveDraftIngredients(next);
      return next;
    });
  };

  const handleClearStaged = () => {
    setStagedItems([]);
    void nutritionStorage.clearDraftIngredients();
  };

  const handleSaveMeal = () => {
    if (stagedItems.length === 0) return;

    const finalName = mealName.trim() || inferDefaultMealName();
    const newMeal: LoggedMeal = {
      id: generateId(),
      name: finalName,
      dateKey,
      createdAt: new Date().toISOString(),
      ingredients: stagedItems,
      totals: sumMacros(stagedItems),
    };

    void nutritionStorage.saveMeal(newMeal).then(() => {
      setMeals((prev) => [newMeal, ...prev]);
      setStagedItems([]);
      void nutritionStorage.clearDraftIngredients();
      setMealName(inferDefaultMealName());
      setActiveView("today");
      showToast(
        `Saved "${newMeal.name}" (${newMeal.totals.calories.toLocaleString()} kcal).`
      );
    });
  };

  const handleDeleteMeal = (mealId: string) => {
    void nutritionStorage.deleteMeal(mealId).then(() => {
      setMeals((prev) => prev.filter((meal) => meal.id !== mealId));
      showToast("Meal deleted.");
    });
  };

  const handleSaveGoals = (nextGoals: MacroGoals) => {
    void nutritionStorage.saveDailyGoals(nextGoals).then((saved) => {
      setGoals(saved);
      showToast("Daily macro goals updated.");
    });
  };

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      {/* Top App Bar */}
      <header className="sticky top-0 z-30 border-b border-border bg-canvas/90 backdrop-blur-md">
        <div className="mx-auto flex h-15 w-full max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <button
            id="brand-home-btn"
            type="button"
            onClick={() => setActiveView("today")}
            className="flex items-center gap-2.5 text-left"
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
              Today
            </button>
            <button
              id="nav-desktop-builder"
              type="button"
              onClick={() => setActiveView("builder")}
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
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-28 pt-5 sm:px-6 sm:pb-12 sm:pt-7">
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
              isToday={dateKey === todayKey}
              summary={summary}
              mealCount={mealsForDate.length}
              onShiftDate={(delta) =>
                setDateKey((prev) => shiftDateKey(prev, delta))
              }
              onJumpToday={() => setDateKey(todayKey)}
              onEditGoals={() => setIsGoalsOpen(true)}
              onStartMeal={() => setActiveView("builder")}
            />
            <LoggedMealsList
              meals={mealsForDate}
              onDeleteMeal={handleDeleteMeal}
              onStartMeal={() => setActiveView("builder")}
            />
          </div>
        ) : (
          <MealBuilder
            dateKey={dateKey}
            mealName={mealName}
            onChangeMealName={setMealName}
            stagedItems={stagedItems}
            onAddIngredients={handleAddIngredients}
            onUpdateGrams={handleUpdateStagedGrams}
            onRemoveItem={handleRemoveStagedItem}
            onClearAll={handleClearStaged}
            onSaveMeal={handleSaveMeal}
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
            Today
          </button>
          <button
            id="nav-mobile-builder"
            type="button"
            onClick={() => setActiveView("builder")}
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
        onSave={handleSaveGoals}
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
