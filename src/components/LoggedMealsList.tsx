"use client";

import { useState } from "react";
import {
  Camera,
  ChevronDown,
  Clock,
  Loader2,
  Plus,
  ScanBarcode,
  Trash2,
  UtensilsCrossed,
} from "lucide-react";

import { formatIngredientPortion, formatMealTime } from "@/lib/nutrition";
import type { LoggedMeal } from "@/types/nutrition";

/** Props for {@link LoggedMealsList}. */
export interface LoggedMealsListProps {
  /** Meals saved for the currently selected date (sorted newest first). */
  meals: LoggedMeal[];
  /** ID of a meal currently being deleted in Supabase, if any. */
  deletingMealId?: string | null;
  /** Deletes a saved meal by its UUID. */
  onDeleteMeal: (mealId: string) => void;
  /** Opens the Meal Builder view from the empty state CTA. */
  onStartMeal: () => void;
}

/** Formats macro grams concisely without trailing `.0`. */
function fmt(val: number): string {
  return Number.isInteger(val) ? String(val) : val.toFixed(1);
}

/**
 * Collapsible list of meals logged on the selected date.
 * Each meal card expands inline to display its barcode and AI-estimated
 * ingredients along with dual-unit portions (`g` or `pcs`), macros, and a
 * two-tap delete control.
 */
export function LoggedMealsList({
  meals,
  deletingMealId = null,
  onDeleteMeal,
  onStartMeal,
}: LoggedMealsListProps) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const toggleExpand = (mealId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(mealId)) {
        next.delete(mealId);
      } else {
        next.add(mealId);
      }
      return next;
    });
    if (confirmDeleteId === mealId) {
      setConfirmDeleteId(null);
    }
  };

  if (meals.length === 0) {
    return (
      <section aria-label="Logged meals" className="space-y-3">
        <h2 className="text-sm font-bold uppercase tracking-wider text-ink-secondary">
          Logged Meals
        </h2>
        <div className="card-surface flex flex-col items-center justify-center rounded-2xl px-6 py-10 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-muted text-ink-secondary">
            <UtensilsCrossed className="h-5 w-5" />
          </div>
          <p className="mt-4 text-base font-bold text-ink">
            No meals logged yet
          </p>
          <p className="mt-1 max-w-xs text-sm text-ink-secondary">
            Combine barcode-scanned staples with AI food photo estimates or
            re-log a recent meal for this date.
          </p>
          <button
            id="empty-state-build-meal-btn"
            type="button"
            onClick={onStartMeal}
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-emerald px-4 text-sm font-semibold text-white transition hover:bg-emerald-hover active:scale-[0.98]"
          >
            <Plus className="h-4 w-4" />
            Build a meal
          </button>
        </div>
      </section>
    );
  }

  return (
    <section aria-label="Logged meals" className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold uppercase tracking-wider text-ink-secondary">
          Logged Meals ({meals.length})
        </h2>
        <p className="text-xs text-ink-muted">Tap a meal to inspect items</p>
      </div>

      <div className="space-y-2.5">
        {meals.map((meal) => {
          const isExpanded = expandedIds.has(meal.id);
          const hasBarcode = meal.ingredients.some((i) => i.source === "barcode");
          const hasAiPhoto = meal.ingredients.some(
            (i) => i.source === "ai-photo"
          );
          const isConfirmingDelete = confirmDeleteId === meal.id;
          const isDeleting = deletingMealId === meal.id;

          return (
            <article
              key={meal.id}
              className="card-surface animate-enter overflow-hidden rounded-2xl"
            >
              {/* Collapsible Header */}
              <button
                id={`meal-toggle-${meal.id}`}
                type="button"
                aria-expanded={isExpanded}
                aria-controls={`meal-body-${meal.id}`}
                onClick={() => toggleExpand(meal.id)}
                className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-surface-subtle sm:px-5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate text-sm font-bold text-ink sm:text-base">
                      {meal.name}
                    </h3>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-muted">
                      {hasBarcode && (
                        <span
                          title="Contains barcode-scanned items"
                          className="inline-flex items-center rounded-md bg-emerald-soft p-1 text-emerald"
                        >
                          <ScanBarcode className="h-3 w-3" />
                        </span>
                      )}
                      {hasAiPhoto && (
                        <span
                          title="Contains AI photo estimates"
                          className="inline-flex items-center rounded-md bg-carbs-soft p-1 text-carbs"
                        >
                          <Camera className="h-3 w-3" />
                        </span>
                      )}
                    </span>
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-ink-muted tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {formatMealTime(meal.createdAt)}
                    </span>
                    <span>
                      {meal.ingredients.length}{" "}
                      {meal.ingredients.length === 1 ? "item" : "items"}
                    </span>
                    <span className="text-ink-secondary">
                      P {fmt(meal.totals.protein_g)}g · C{" "}
                      {fmt(meal.totals.carbs_g)}g · F {fmt(meal.totals.fat_g)}g
                    </span>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2.5">
                  <div className="text-right tabular-nums">
                    <p className="text-sm font-extrabold text-ink sm:text-base">
                      {meal.totals.calories.toLocaleString()}
                    </p>
                    <p className="text-[11px] font-medium text-ink-muted">kcal</p>
                  </div>
                  <ChevronDown
                    className={`h-4 w-4 text-ink-muted transition-transform duration-200 ${
                      isExpanded ? "rotate-180" : ""
                    }`}
                  />
                </div>
              </button>

              {/* Expanded Ingredients Breakdown */}
              {isExpanded && (
                <div
                  id={`meal-body-${meal.id}`}
                  className="border-t border-border bg-surface-subtle/60 px-4 py-3 sm:px-5"
                >
                  <ul className="divide-y divide-border">
                    {meal.ingredients.map((item) => (
                      <li
                        key={item.id}
                        className="flex items-start justify-between gap-3 py-2.5 first:pt-1 last:pb-1"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-semibold text-ink">
                              {item.name}
                            </span>
                            <span
                              className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                                item.source === "barcode"
                                  ? "bg-emerald-soft text-emerald"
                                  : "bg-carbs-soft text-warning"
                              }`}
                            >
                              {item.source === "barcode" ? "Barcode" : "AI Photo"}
                            </span>
                          </div>
                          {item.brand && (
                            <p className="text-xs text-ink-muted">
                              {item.brand}
                            </p>
                          )}
                          {item.confidenceNote && (
                            <p className="mt-0.5 text-xs leading-snug text-ink-muted">
                              {item.confidenceNote}
                            </p>
                          )}
                        </div>

                        <div className="shrink-0 text-right tabular-nums">
                          <p className="text-sm font-bold text-ink">
                            {item.calories} kcal{" "}
                            <span className="font-mono text-xs font-medium text-ink-muted">
                              ({formatIngredientPortion(item)})
                            </span>
                          </p>
                          <p className="text-[11px] text-ink-secondary">
                            <span className="font-medium text-protein">
                              {fmt(item.protein_g)}P
                            </span>{" "}
                            ·{" "}
                            <span className="font-medium text-carbs">
                              {fmt(item.carbs_g)}C
                            </span>{" "}
                            ·{" "}
                            <span className="font-medium text-fat">
                              {fmt(item.fat_g)}F
                            </span>
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-3 flex items-center justify-end gap-2 border-t border-border pt-3">
                    {isConfirmingDelete ? (
                      <>
                        <span className="mr-auto text-xs font-medium text-danger">
                          Remove this meal?
                        </span>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink-secondary hover:text-ink disabled:opacity-50"
                        >
                          Cancel
                        </button>
                        <button
                          id={`meal-confirm-delete-${meal.id}`}
                          type="button"
                          disabled={isDeleting}
                          onClick={() => {
                            setConfirmDeleteId(null);
                            onDeleteMeal(meal.id);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-danger px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60"
                        >
                          {isDeleting && (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          )}
                          Delete
                        </button>
                      </>
                    ) : (
                      <button
                        id={`meal-delete-${meal.id}`}
                        type="button"
                        disabled={isDeleting}
                        onClick={() => setConfirmDeleteId(meal.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-ink-muted transition hover:bg-danger-soft hover:text-danger disabled:opacity-50"
                      >
                        {isDeleting ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                        Delete meal
                      </button>
                    )}
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
