"use client";

import { useState } from "react";
import { ArrowLeft, Calendar, Camera, History, ScanBarcode } from "lucide-react";

import { BarcodeScannerPanel } from "@/components/BarcodeScannerPanel";
import { CurrentMealStagingList } from "@/components/CurrentMealStagingList";
import { PhotoEstimatorPanel } from "@/components/PhotoEstimatorPanel";
import { SavedMealsPicker } from "@/components/SavedMealsPicker";
import { formatDateHeading } from "@/lib/nutrition";
import type {
  IngredientUnit,
  LoggedMeal,
  MealIngredient,
} from "@/types/nutrition";

/** Input tab modes inside the Hybrid "Build a Meal" workflow. */
export type BuilderMethod = "barcode" | "ai-photo" | "recent";

/** Props for {@link MealBuilder}. */
export interface MealBuilderProps {
  /** Target local date key (`YYYY-MM-DD`) where the meal will be saved. */
  dateKey: string;
  /** True when `dateKey` matches today's local calendar date. */
  isToday: boolean;
  /** Initial input tab shown when opening the builder. */
  initialMethod?: BuilderMethod;
  /** Meal label edited by the user (e.g. "Post-Workout Lunch"). */
  mealName: string;
  /** Updates the meal label. */
  onChangeMealName: (name: string) => void;
  /** Current unified staging list combining barcode, AI, and reloaded ingredients. */
  stagedItems: MealIngredient[];
  /** Previously logged meals fetched from Supabase for the Saved / Recent picker. */
  recentMeals: LoggedMeal[];
  /** True while recent meals are loading from Supabase. */
  isLoadingRecent?: boolean;
  /** True while saving the current staged meal to Supabase. */
  isSavingMeal?: boolean;
  /** ID of a recent meal currently being re-logged immediately. */
  loggingMealId?: string | null;
  /** Appends one or more newly created ingredients to the staging list. */
  onAddIngredients: (items: MealIngredient[]) => void;
  /** Updates a staged item's quantity in its current unit (`"g"` or `"pieces"`). */
  onUpdateQuantity: (id: string, quantity: number) => void;
  /** Switches a staged item between `"g"` and `"pieces"`. */
  onUpdateUnit: (id: string, unit: IngredientUnit) => void;
  /** Updates a staged item's `grams_per_piece` weight live. */
  onUpdateGramsPerPiece: (id: string, gramsPerPiece: number) => void;
  /** Removes a single staged item. */
  onRemoveItem: (id: string) => void;
  /** Empties the staging list. */
  onClearAll: () => void;
  /** Persists the current staged meal to Supabase. */
  onSaveMeal: () => void;
  /** Immediately logs a copy of a recent meal onto `dateKey`. */
  onLogMealAgain: (meal: LoggedMeal) => void;
  /** Loads a recent meal's ingredients (preserving `g`/`pcs`) into the staging tray. */
  onLoadMealToEdit: (meal: LoggedMeal) => void;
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
 * Hybrid "Build a Meal" workspace pairing Method A (Barcode Scanner),
 * Method B (AI Food Photo Estimator), and the **Saved / Recent Meals** picker
 * side-by-side with the unified {@link CurrentMealStagingList} on desktop
 * (stacked cleanly on mobile).
 */
export function MealBuilder({
  dateKey,
  isToday,
  initialMethod = "barcode",
  mealName,
  onChangeMealName,
  stagedItems,
  recentMeals,
  isLoadingRecent = false,
  isSavingMeal = false,
  loggingMealId = null,
  onAddIngredients,
  onUpdateQuantity,
  onUpdateUnit,
  onUpdateGramsPerPiece,
  onRemoveItem,
  onClearAll,
  onSaveMeal,
  onLogMealAgain,
  onLoadMealToEdit,
  onBackToToday,
}: MealBuilderProps) {
  const [activeMethod, setActiveMethod] = useState<BuilderMethod>(initialMethod);

  return (
    <section aria-label="Build a meal" className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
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
            Combine packaged barcodes, AI photo estimates, or saved meals in
            grams or pieces.
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold tabular-nums ${
            isToday
              ? "bg-surface-muted text-ink-secondary"
              : "bg-emerald-soft text-emerald"
          }`}
        >
          <Calendar className="h-3.5 w-3.5" />
          Logging to {formatDateHeading(dateKey)} ({dateKey})
        </span>
      </div>

      {/* Responsive 2-Column Workspace */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* Left Column: Meal Name + 3-Tab Switcher + Active Tool Panel */}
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

          {/* Segmented Method A / Method B / Saved-Recent Card */}
          <div className="card-surface rounded-2xl p-4 sm:p-5">
            <div
              role="tablist"
              aria-label="Ingredient input method"
              className="mb-4 grid grid-cols-3 gap-1 rounded-xl bg-surface-muted p-1"
            >
              <button
                id="method-tab-barcode"
                type="button"
                role="tab"
                aria-selected={activeMethod === "barcode"}
                onClick={() => setActiveMethod("barcode")}
                className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-bold transition sm:text-sm ${
                  activeMethod === "barcode"
                    ? "bg-surface text-ink shadow-sm"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                <ScanBarcode className="h-4 w-4 shrink-0 text-emerald" />
                <span className="truncate">Barcode</span>
              </button>

              <button
                id="method-tab-photo"
                type="button"
                role="tab"
                aria-selected={activeMethod === "ai-photo"}
                onClick={() => setActiveMethod("ai-photo")}
                className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-bold transition sm:text-sm ${
                  activeMethod === "ai-photo"
                    ? "bg-surface text-ink shadow-sm"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                <Camera className="h-4 w-4 shrink-0 text-carbs" />
                <span className="truncate">AI Photo</span>
              </button>

              <button
                id="method-tab-recent"
                type="button"
                role="tab"
                aria-selected={activeMethod === "recent"}
                onClick={() => setActiveMethod("recent")}
                className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-bold transition sm:text-sm ${
                  activeMethod === "recent"
                    ? "bg-surface text-ink shadow-sm"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                <History className="h-4 w-4 shrink-0 text-fat" />
                <span className="truncate">Saved</span>
              </button>
            </div>

            {activeMethod === "barcode" ? (
              <BarcodeScannerPanel
                onAddIngredient={(ingredient) => onAddIngredients([ingredient])}
              />
            ) : activeMethod === "ai-photo" ? (
              <PhotoEstimatorPanel onAddIngredients={onAddIngredients} />
            ) : (
              <SavedMealsPicker
                recentMeals={recentMeals}
                activeDateKey={dateKey}
                isLoading={isLoadingRecent}
                loggingMealId={loggingMealId}
                onLogAgain={onLogMealAgain}
                onLoadToEdit={onLoadMealToEdit}
              />
            )}
          </div>
        </div>

        {/* Right Column (sticky on desktop): Unified Current Meal Staging List */}
        <div className="lg:sticky lg:top-20 lg:col-span-5">
          <CurrentMealStagingList
            items={stagedItems}
            dateKey={dateKey}
            isSaving={isSavingMeal}
            onUpdateQuantity={onUpdateQuantity}
            onUpdateUnit={onUpdateUnit}
            onUpdateGramsPerPiece={onUpdateGramsPerPiece}
            onRemoveItem={onRemoveItem}
            onClearAll={onClearAll}
            onSaveMeal={onSaveMeal}
          />
        </div>
      </div>
    </section>
  );
}
