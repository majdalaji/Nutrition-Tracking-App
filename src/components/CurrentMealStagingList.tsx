"use client";

import { Check, Loader2, Minus, Plus, Trash2, Utensils } from "lucide-react";

import { formatDateHeading, sumMacros } from "@/lib/nutrition";
import type { IngredientUnit, MealIngredient } from "@/types/nutrition";

/** Props for {@link CurrentMealStagingList}. */
export interface CurrentMealStagingListProps {
  /** Unified list of barcode, AI-estimated, and reloaded ingredients pending save. */
  items: MealIngredient[];
  /** Target local `YYYY-MM-DD` date where the meal will be logged. */
  dateKey?: string;
  /** True while the meal is being persisted to Supabase. */
  isSaving?: boolean;
  /** Updates a single item's quantity in its current unit (`"g"` or `"pieces"`). */
  onUpdateQuantity: (id: string, quantity: number) => void;
  /** Switches a single item between `"g"` and `"pieces"`. */
  onUpdateUnit: (id: string, unit: IngredientUnit) => void;
  /** Updates a single item's `grams_per_piece` weight (recalculates macros live in `pieces` mode). */
  onUpdateGramsPerPiece: (id: string, gramsPerPiece: number) => void;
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
 * Unified "Current Meal" staging list rendering barcode-scanned items,
 * AI-photo estimates, and reloaded Saved / Recent meal ingredients through
 * the shared {@link MealIngredient} interface.
 *
 * Every row includes a compact **`g` | `pcs`** toggle, numeric stepper input,
 * and (in `pieces` mode) an inline weight-per-piece input so adjusting grams,
 * piece count, or weight per piece updates calories and macros in real time.
 */
export function CurrentMealStagingList({
  items,
  dateKey,
  isSaving = false,
  onUpdateQuantity,
  onUpdateUnit,
  onUpdateGramsPerPiece,
  onRemoveItem,
  onClearAll,
  onSaveMeal,
}: CurrentMealStagingListProps) {
  const totals = sumMacros(items);

  return (
    <section
      aria-label="Current meal staging list"
      className="card-surface flex flex-col overflow-hidden rounded-2xl"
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
                ? "Add items via barcode, photo, or recent meals"
                : `${items.length} ${items.length === 1 ? "ingredient" : "ingredients"}${
                    dateKey ? ` · ${formatDateHeading(dateKey)}` : ""
                  }`}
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
            Scan a packaged staple, snap an unlabelled dish, or load a recent
            meal. Adjust grams or piece counts together before saving.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-border px-4 sm:px-5">
          {items.map((item) => {
            const isPieces = item.unit === "pieces";
            const stepAmount = isPieces ? 1 : 10;

            return (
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
                      <p className="mt-0.5 text-xs text-ink-muted">
                        {item.brand}
                      </p>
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

                {/* Inline Unit Toggle, Quantity Stepper & Proportional Macro Readout */}
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {/* g / pcs Segmented Toggle */}
                    <div
                      role="group"
                      aria-label={`Unit for ${item.name}`}
                      className="inline-flex h-9 items-center rounded-xl bg-surface-muted p-0.5"
                    >
                      <button
                        id={`staged-unit-g-${item.id}`}
                        type="button"
                        aria-pressed={!isPieces}
                        onClick={() => onUpdateUnit(item.id, "g")}
                        className={`h-8 rounded-lg px-2.5 font-mono text-[11px] font-bold transition ${
                          !isPieces
                            ? "bg-surface text-ink shadow-xs"
                            : "text-ink-muted hover:text-ink"
                        }`}
                      >
                        g
                      </button>
                      <button
                        id={`staged-unit-pieces-${item.id}`}
                        type="button"
                        aria-pressed={isPieces}
                        onClick={() => onUpdateUnit(item.id, "pieces")}
                        className={`h-8 rounded-lg px-2.5 font-mono text-[11px] font-bold transition ${
                          isPieces
                            ? "bg-surface text-emerald shadow-xs"
                            : "text-ink-muted hover:text-ink"
                        }`}
                      >
                        pcs
                      </button>
                    </div>

                    {/* Quantity Stepper */}
                    <div className="inline-flex items-center rounded-xl border border-border bg-surface-subtle p-0.5">
                      <button
                        type="button"
                        aria-label={`Decrease ${isPieces ? "pieces" : "grams"} for ${item.name} by ${stepAmount}`}
                        onClick={() =>
                          onUpdateQuantity(
                            item.id,
                            Math.max(
                              0,
                              Math.round((item.quantity - stepAmount) * 100) /
                                100
                            )
                          )
                        }
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary transition hover:bg-surface hover:text-ink active:scale-95"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <div className="flex items-center px-1">
                        <input
                          id={`staged-qty-${item.id}`}
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={isPieces ? 1000 : 10000}
                          step={isPieces ? "0.5" : "1"}
                          aria-label={`${isPieces ? "Pieces" : "Weight in grams"} for ${item.name}`}
                          value={item.quantity === 0 ? "" : item.quantity}
                          placeholder="0"
                          onChange={(event) => {
                            const raw = event.target.value;
                            const parsed = raw === "" ? 0 : Number(raw);
                            if (Number.isFinite(parsed) && parsed >= 0) {
                              onUpdateQuantity(item.id, parsed);
                            }
                          }}
                          className="w-12 bg-transparent text-center font-mono text-sm font-bold text-ink tabular-nums outline-none"
                        />
                        <span className="pr-1 font-mono text-xs text-ink-muted">
                          {isPieces ? "pcs" : "g"}
                        </span>
                      </div>
                      <button
                        type="button"
                        aria-label={`Increase ${isPieces ? "pieces" : "grams"} for ${item.name} by ${stepAmount}`}
                        onClick={() =>
                          onUpdateQuantity(
                            item.id,
                            Math.round((item.quantity + stepAmount) * 100) / 100
                          )
                        }
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary transition hover:bg-surface hover:text-ink active:scale-95"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="text-right tabular-nums">
                    <p className="text-sm font-extrabold text-ink">
                      {item.calories} kcal
                    </p>
                    <p className="text-[11px] font-medium text-ink-secondary">
                      <span className="text-protein">
                        {fmt(item.protein_g)}P
                      </span>{" "}
                      ·{" "}
                      <span className="text-carbs">{fmt(item.carbs_g)}C</span> ·{" "}
                      <span className="text-fat">{fmt(item.fat_g)}F</span>
                    </p>
                  </div>
                </div>

                {/* Inline Weight-per-Piece Editor (pieces mode only) */}
                {isPieces && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-ink-muted tabular-nums">
                    <label
                      htmlFor={`staged-gpp-${item.id}`}
                      className="font-medium"
                    >
                      Weight/pc:
                    </label>
                    <div className="inline-flex items-center rounded-lg border border-border bg-surface-subtle px-1.5 focus-within:border-emerald">
                      <input
                        id={`staged-gpp-${item.id}`}
                        type="number"
                        inputMode="decimal"
                        min={0.5}
                        max={10000}
                        step="1"
                        aria-label={`Grams per piece for ${item.name}`}
                        value={
                          item.grams_per_piece === undefined ||
                          item.grams_per_piece === 0
                            ? ""
                            : item.grams_per_piece
                        }
                        placeholder="50"
                        onChange={(event) => {
                          const raw = event.target.value;
                          const parsed = raw === "" ? 0 : Number(raw);
                          if (Number.isFinite(parsed) && parsed >= 0) {
                            onUpdateGramsPerPiece(item.id, parsed);
                          }
                        }}
                        className="h-6 w-12 bg-transparent text-right font-mono text-[11px] font-bold text-ink outline-none"
                      />
                      <span className="ml-0.5 font-mono text-[11px]">g</span>
                    </div>
                    <span className="font-medium text-ink-secondary">
                      (= {fmt(item.grams)}g total)
                    </span>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* Footer Actions */}
      <div className="flex items-center justify-between gap-3 border-t border-border bg-surface-subtle/50 px-4 py-3.5 sm:px-5">
        <button
          id="clear-staged-btn"
          type="button"
          disabled={items.length === 0 || isSaving}
          onClick={onClearAll}
          className="h-11 rounded-xl px-3.5 text-sm font-semibold text-ink-secondary transition hover:bg-surface-muted hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
        >
          Clear
        </button>

        <button
          id="save-meal-btn"
          type="button"
          disabled={items.length === 0 || isSaving}
          onClick={onSaveMeal}
          className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald px-5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-hover active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
        >
          {isSaving ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Saving…
            </>
          ) : (
            <>
              <Check className="h-4 w-4" />
              Save Meal
            </>
          )}
        </button>
      </div>
    </section>
  );
}
