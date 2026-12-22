"use client";

import { useState } from "react";
import { ArrowLeft, Camera, ScanBarcode } from "lucide-react";

import { BarcodeScannerPanel } from "@/components/BarcodeScannerPanel";
import { CurrentMealStagingList } from "@/components/CurrentMealStagingList";
import { PhotoEstimatorPanel } from "@/components/PhotoEstimatorPanel";
import { formatDateHeading } from "@/lib/nutrition";
import type { MealIngredient } from "@/types/nutrition";

/** Input tab modes inside the Hybrid "Build a Meal" workflow. */
type BuilderMethod = "barcode" | "ai-photo";

/** Props for {@link MealBuilder}. */
export interface MealBuilderProps {
  /** Target local date key (`YYYY-MM-DD`) where the meal will be saved. */
  dateKey: string;
  /** Meal label edited by the user (e.g. "Post-Workout Lunch"). */
  mealName: string;
  /** Updates the meal label. */
  onChangeMealName: (name: string) => void;
  /** Current unified staging list combining barcode & AI ingredients. */
  stagedItems: MealIngredient[];
  /** Appends one or more newly created ingredients to the staging list. */
  onAddIngredients: (items: MealIngredient[]) => void;
  /** Scales a staged item's macros proportionally to `grams`. */
  onUpdateGrams: (id: string, grams: number) => void;
  /** Removes a single staged item. */
  onRemoveItem: (id: string) => void;
  /** Empties the staging list. */
  onClearAll: () => void;
  /** Persists the current staged meal to the storage repository. */
  onSaveMeal: () => void;
  /** Navigates back to the Daily Dashboard. */
  onBackToToday: () => void;
}

/** Quick preset labels to minimize mobile typing. */
const MEAL_NAME_PRESETS = [
  "Breakfast",
  "Lunch",
  "Dinner",
  "Snack",
  "Post-Workout",
] as const;

/**
 * Hybrid "Build a Meal" workspace pairing Method A (Barcode Scanner) and
 * Method B (AI Food Photo Estimator) side-by-side with the unified
 * {@link CurrentMealStagingList} on desktop (stacked cleanly on mobile).
 */
export function MealBuilder({
  dateKey,
  mealName,
  onChangeMealName,
  stagedItems,
  onAddIngredients,
  onUpdateGrams,
  onRemoveItem,
  onClearAll,
  onSaveMeal,
  onBackToToday,
}: MealBuilderProps) {
  const [activeMethod, setActiveMethod] = useState<BuilderMethod>("barcode");

  return (
    <section aria-label="Build a meal" className="space-y-5">
      {/* Header Row */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <button
            id="builder-back-btn"
            type="button"
            onClick={onBackToToday}
            className="mb-1.5 inline-flex items-center gap-1 text-xs font-semibold text-ink-secondary transition hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to {formatDateHeading(dateKey)}
          </button>
          <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">
            Build a Meal
          </h1>
          <p className="mt-0.5 text-xs text-ink-secondary sm:text-sm">
            Combine exact packaged barcodes and AI photo estimates into one meal.
          </p>
        </div>
      </div>

      {/* Responsive 2-Column Workspace */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* Left Column: Meal Name + Method Switcher + Active Tool Panel */}
        <div className="space-y-4 lg:col-span-7">
          {/* Meal Label Input Card */}
          <div className="card-surface rounded-2xl p-4 sm:p-5">
            <label
              htmlFor="meal-name-input"
              className="block text-xs font-bold uppercase tracking-wider text-ink-secondary"
            >
              Meal Name
            </label>
            <input
              id="meal-name-input"
              type="text"
              maxLength={60}
              placeholder="e.g. Post-Workout Chicken Bowl"
              value={mealName}
              onChange={(event) => onChangeMealName(event.target.value)}
              className="mt-2 h-11 w-full rounded-xl border border-border bg-surface-subtle px-3.5 text-sm font-semibold text-ink outline-none transition focus:border-emerald focus:bg-surface focus:ring-2 focus:ring-emerald/15"
            />
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {MEAL_NAME_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onChangeMealName(preset)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                    mealName === preset
                      ? "bg-ink text-white"
                      : "bg-surface-muted text-ink-secondary hover:text-ink"
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {/* Segmented Method A / B Card */}
          <div className="card-surface rounded-2xl p-4 sm:p-5">
            <div
              role="tablist"
              aria-label="Ingredient input method"
              className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-surface-muted p-1"
            >
              <button
                id="method-tab-barcode"
                type="button"
                role="tab"
                aria-selected={activeMethod === "barcode"}
                onClick={() => setActiveMethod("barcode")}
                className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition sm:text-sm ${
                  activeMethod === "barcode"
                    ? "bg-surface text-ink shadow-sm"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                <ScanBarcode className="h-4 w-4 text-emerald" />
                <span>Barcode</span>
              </button>

              <button
                id="method-tab-photo"
                type="button"
                role="tab"
                aria-selected={activeMethod === "ai-photo"}
                onClick={() => setActiveMethod("ai-photo")}
                className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition sm:text-sm ${
                  activeMethod === "ai-photo"
                    ? "bg-surface text-ink shadow-sm"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                <Camera className="h-4 w-4 text-carbs" />
                <span>AI Food Photo</span>
              </button>
            </div>

            {activeMethod === "barcode" ? (
              <BarcodeScannerPanel
                onAddIngredient={(ingredient) => onAddIngredients([ingredient])}
              />
            ) : (
              <PhotoEstimatorPanel onAddIngredients={onAddIngredients} />
            )}
          </div>
        </div>

        {/* Right Column (sticky on desktop): Unified Current Meal Staging List */}
        <div className="lg:sticky lg:top-20 lg:col-span-5">
          <CurrentMealStagingList
            items={stagedItems}
            onUpdateGrams={onUpdateGrams}
            onRemoveItem={onRemoveItem}
            onClearAll={onClearAll}
            onSaveMeal={onSaveMeal}
          />
        </div>
      </div>
    </section>
  );
}
