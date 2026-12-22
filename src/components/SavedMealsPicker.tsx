"use client";

import { useMemo, useState } from "react";
import {
  Calendar,
  CopyPlus,
  History,
  Loader2,
  PencilLine,
  Search,
} from "lucide-react";

import { formatDateHeading, formatIngredientPortion } from "@/lib/nutrition";
import type { LoggedMeal } from "@/types/nutrition";

/** Props for {@link SavedMealsPicker}. */
export interface SavedMealsPickerProps {
  /** Previously logged meals fetched from Supabase (newest first). */
  recentMeals: LoggedMeal[];
  /** Currently active dashboard date key (`YYYY-MM-DD`) where "Log Again" inserts. */
  activeDateKey: string;
  /** True while recent meals are being fetched from Supabase. */
  isLoading?: boolean;
  /** ID of a meal currently being cloned/logged again, if any. */
  loggingMealId?: string | null;
  /** Logs a fresh copy of `meal` immediately onto `activeDateKey`. */
  onLogAgain: (meal: LoggedMeal) => void;
  /** Loads `meal`'s saved ingredients (preserving `g` / `pcs`) into the staging list. */
  onLoadToEdit: (meal: LoggedMeal) => void;
}

/** Formats macro grams concisely without trailing `.0`. */
function fmt(val: number): string {
  return Number.isInteger(val) ? String(val) : val.toFixed(1);
}

/**
 * Reusable Saved / Recent Meals picker backed by Supabase history.
 *
 * Lets users search previously logged meals and either:
 * - **Log Again** immediately to the currently selected date, or
 * - **Load to Edit** into the Current Meal staging tray with exact `g` or
 *   `pieces` quantities preserved—no re-scanning required.
 */
export function SavedMealsPicker({
  recentMeals,
  activeDateKey,
  isLoading = false,
  loggingMealId = null,
  onLogAgain,
  onLoadToEdit,
}: SavedMealsPickerProps) {
  const [query, setQuery] = useState("");

  const filteredMeals = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return recentMeals;
    return recentMeals.filter(
      (meal) =>
        meal.name.toLowerCase().includes(trimmed) ||
        meal.ingredients.some((item) =>
          item.name.toLowerCase().includes(trimmed)
        )
    );
  }, [recentMeals, query]);

  if (isLoading) {
    return (
      <div className="space-y-3 py-2">
        <div className="h-10 animate-pulse rounded-xl bg-surface-muted" />
        <div className="h-28 animate-pulse rounded-2xl bg-surface-muted" />
        <div className="h-28 animate-pulse rounded-2xl bg-surface-muted" />
      </div>
    );
  }

  if (recentMeals.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border-strong bg-surface-subtle px-5 py-8 text-center">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-surface-muted text-ink-muted">
          <History className="h-5 w-5" />
        </div>
        <p className="mt-3 text-sm font-bold text-ink">
          No recent meals saved yet
        </p>
        <p className="mt-1 max-w-xs text-xs leading-relaxed text-ink-secondary">
          Once you save a meal to Supabase, it will appear here so you can log
          it again or reload its ingredients in one tap.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* Search Filter */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
        <input
          id="saved-meals-search"
          type="search"
          placeholder="Search meal or ingredient name…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="h-10 w-full rounded-xl border border-border bg-surface-subtle pl-10 pr-3 text-sm text-ink outline-none transition focus:border-emerald focus:bg-surface focus:ring-2 focus:ring-emerald/15"
        />
      </div>

      <p className="text-[11px] font-medium text-ink-muted">
        “Log Again” saves directly to{" "}
        <span className="font-bold text-ink">
          {formatDateHeading(activeDateKey)} ({activeDateKey})
        </span>
        .
      </p>

      {filteredMeals.length === 0 ? (
        <p className="rounded-xl bg-surface-subtle px-4 py-6 text-center text-xs font-medium text-ink-muted">
          No saved meals match “{query.trim()}”.
        </p>
      ) : (
        <ul className="max-h-[420px] space-y-2.5 overflow-y-auto pr-0.5">
          {filteredMeals.map((meal) => {
            const isLogging = loggingMealId === meal.id;

            return (
              <li
                key={meal.id}
                className="rounded-2xl border border-border bg-surface-subtle/75 p-3.5 transition hover:border-border-strong hover:bg-surface"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold text-ink">
                      {meal.name}
                    </h3>
                    <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-ink-muted tabular-nums">
                      <Calendar className="h-3 w-3" />
                      {formatDateHeading(meal.dateKey)} · {meal.dateKey}
                    </p>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <p className="text-sm font-extrabold text-ink">
                      {meal.totals.calories.toLocaleString()} kcal
                    </p>
                    <p className="text-[11px] font-medium text-ink-secondary">
                      <span className="text-protein">
                        {fmt(meal.totals.protein_g)}P
                      </span>{" "}
                      ·{" "}
                      <span className="text-carbs">
                        {fmt(meal.totals.carbs_g)}C
                      </span>{" "}
                      ·{" "}
                      <span className="text-fat">{fmt(meal.totals.fat_g)}F</span>
                    </p>
                  </div>
                </div>

                {/* Ingredient Pills preserving g / pieces quantities */}
                {meal.ingredients.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {meal.ingredients.slice(0, 5).map((item) => (
                      <span
                        key={item.id}
                        className="rounded-lg bg-surface px-2 py-0.5 text-[11px] font-medium text-ink-secondary ring-1 ring-border tabular-nums"
                      >
                        {item.name}{" "}
                        <span className="font-mono text-ink-muted">
                          ({formatIngredientPortion(item)})
                        </span>
                      </span>
                    ))}
                    {meal.ingredients.length > 5 && (
                      <span className="rounded-lg bg-surface-muted px-2 py-0.5 text-[11px] font-semibold text-ink-muted">
                        +{meal.ingredients.length - 5} more
                      </span>
                    )}
                  </div>
                )}

                {/* Action Buttons */}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    id={`saved-meal-log-again-${meal.id}`}
                    type="button"
                    disabled={loggingMealId !== null}
                    onClick={() => onLogAgain(meal)}
                    className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald px-3 text-xs font-bold text-white transition hover:bg-emerald-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-55"
                  >
                    {isLogging ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Logging…
                      </>
                    ) : (
                      <>
                        <CopyPlus className="h-3.5 w-3.5" />
                        Log Again
                      </>
                    )}
                  </button>

                  <button
                    id={`saved-meal-load-edit-${meal.id}`}
                    type="button"
                    disabled={loggingMealId !== null}
                    onClick={() => onLoadToEdit(meal)}
                    className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-bold text-ink transition hover:border-border-strong hover:bg-surface-muted active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-55"
                  >
                    <PencilLine className="h-3.5 w-3.5 text-ink-secondary" />
                    Load to Edit
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
