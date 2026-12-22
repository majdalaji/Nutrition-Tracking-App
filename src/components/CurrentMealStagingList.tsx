"use client";

import { Check, Minus, Plus, Trash2, Utensils } from "lucide-react";

import { sumMacros } from "@/lib/nutrition";
import type { MealIngredient } from "@/types/nutrition";

/** Props for {@link CurrentMealStagingList}. */
export interface CurrentMealStagingListProps {
  /** Unified list of barcode and AI-estimated ingredients pending save. */
  items: MealIngredient[];
  /** Updates a single item's gram weight (macros scale from `per100g`). */
  onUpdateGrams: (id: string, grams: number) => void;
  /** Removes a single item from the staging list. */
  onRemoveItem: (id: string) => void;
  /** Clears all staged items. */
  onClearAll: () => void;
  /** Finalizes and persists the staged meal. */
  onSaveMeal: () => void;
}

/** Formats macro numbers without unnecessary trailing `.0`. */
function fmt(val: number): string {
  return Number.isInteger(val) ? String(val) : val.toFixed(1);
}

/**
 * Unified "Current Meal" staging list rendering both barcode-scanned items
 * and AI-photo estimates through the shared {@link MealIngredient} interface.
 *
 * Provides inline gram weight editing (recalculating calories, protein, carbs,
 * and fat proportionally in real time) and item removal before saving.
 */
export function CurrentMealStagingList({
  items,
  onUpdateGrams,
  onRemoveItem,
  onClearAll,
  onSaveMeal,
}: CurrentMealStagingListProps) {
  const totals = sumMacros(items);

  return (
    <section
      aria-label="Current meal staging list"
      className="card-surface flex flex-col rounded-2xl overflow-hidden"
    >
      {/* Header + Live Staged Totals */}
      <div className="border-b border-border bg-surface-subtle/70 px-4 py-3.5 sm:px-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold tracking-tight text-ink">
              Current Meal
            </h2>
            <p className="text-xs text-ink-muted">
              {items.length === 0
                ? "Add items via barcode or food photo"
                : `${items.length} ${items.length === 1 ? "ingredient" : "ingredients"} staged`}
            </p>
          </div>
          <div className="text-right tabular-nums">
            <p
              id="staged-total-calories"
              className="text-xl font-extrabold tracking-tight text-ink"
            >
              {totals.calories.toLocaleString()}{" "}
              <span className="text-xs font-semibold text-ink-muted">kcal</span>
            </p>
          </div>
        </div>

        {/* Live Macro Totals Strip */}
        <div className="mt-3 grid grid-cols-3 gap-2 text-center tabular-nums">
          <div className="rounded-lg bg-protein-soft px-2 py-1.5">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-protein">
              Protein
            </p>
            <p
              id="staged-total-protein"
              className="text-sm font-bold text-ink"
            >
              {fmt(totals.protein_g)}g
            </p>
          </div>
          <div className="rounded-lg bg-carbs-soft px-2 py-1.5">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-warning">
              Carbs
            </p>
            <p id="staged-total-carbs" className="text-sm font-bold text-ink">
              {fmt(totals.carbs_g)}g
            </p>
          </div>
          <div className="rounded-lg bg-fat-soft px-2 py-1.5">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-fat">
              Fat
            </p>
            <p id="staged-total-fat" className="text-sm font-bold text-ink">
              {fmt(totals.fat_g)}g
            </p>
          </div>
        </div>
      </div>

      {/* Staged Items List */}
      {items.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-surface-muted text-ink-muted">
            <Utensils className="h-5 w-5" />
          </div>
          <p className="mt-3 text-sm font-semibold text-ink">
            Your meal tray is empty
          </p>
          <p className="mt-1 max-w-xs text-xs leading-relaxed text-ink-muted">
            Scan a packaged staple with Method A or snap an unlabelled dish with
            Method B. Both appear here so you can adjust weights together.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-border px-4 sm:px-5">
          {items.map((item) => (
            <li
              key={item.id}
              data-testid={`staged-item-${item.source}`}
              className="animate-enter py-3.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-bold text-ink">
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
                    <p className="mt-0.5 text-xs text-ink-muted">{item.brand}</p>
                  )}
                  {item.confidenceNote && (
                    <p className="mt-1 text-xs leading-snug text-ink-muted">
                      {item.confidenceNote}
                    </p>
                  )}
                </div>

                <button
                  id={`remove-staged-${item.id}`}
                  type="button"
                  aria-label={`Remove ${item.name}`}
                  onClick={() => onRemoveItem(item.id)}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-muted transition hover:bg-danger-soft hover:text-danger"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              {/* Inline Gram Editor & Proportional Macro Readout */}
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex items-center rounded-xl border border-border bg-surface-subtle p-0.5">
                  <button
                    type="button"
                    aria-label={`Decrease grams for ${item.name} by 10`}
                    onClick={() =>
                      onUpdateGrams(item.id, Math.max(0, item.grams - 10))
                    }
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary transition hover:bg-surface hover:text-ink active:scale-95"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <div className="flex items-center px-1">
                    <input
                      id={`staged-grams-${item.id}`}
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={10000}
                      step="1"
                      aria-label={`Weight in grams for ${item.name}`}
                      value={item.grams === 0 ? "" : item.grams}
                      placeholder="0"
                      onChange={(event) => {
                        const raw = event.target.value;
                        const parsed = raw === "" ? 0 : Number(raw);
                        if (Number.isFinite(parsed) && parsed >= 0) {
                          onUpdateGrams(item.id, parsed);
                        }
                      }}
                      className="w-14 bg-transparent text-center font-mono text-sm font-bold text-ink tabular-nums outline-none"
                    />
                    <span className="pr-1 font-mono text-xs text-ink-muted">
                      g
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label={`Increase grams for ${item.name} by 10`}
                    onClick={() => onUpdateGrams(item.id, item.grams + 10)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary transition hover:bg-surface hover:text-ink active:scale-95"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="text-right tabular-nums">
                  <p className="text-sm font-extrabold text-ink">
                    {item.calories} kcal
                  </p>
                  <p className="text-[11px] font-medium text-ink-secondary">
                    <span className="text-protein">{fmt(item.protein_g)}P</span>{" "}
                    · <span className="text-carbs">{fmt(item.carbs_g)}C</span> ·{" "}
                    <span className="text-fat">{fmt(item.fat_g)}F</span>
                  </p>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* Footer Actions */}
      <div className="flex items-center justify-between gap-3 border-t border-border bg-surface-subtle/50 px-4 py-3.5 sm:px-5">
        <button
          id="clear-staged-btn"
          type="button"
          disabled={items.length === 0}
          onClick={onClearAll}
          className="h-11 rounded-xl px-3.5 text-sm font-semibold text-ink-secondary transition hover:bg-surface-muted hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
        >
          Clear
        </button>

        <button
          id="save-meal-btn"
          type="button"
          disabled={items.length === 0}
          onClick={onSaveMeal}
          className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald px-5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-hover active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 sm:flex-none"
        >
          <Check className="h-4 w-4" />
          Save Meal
        </button>
      </div>
    </section>
  );
}
