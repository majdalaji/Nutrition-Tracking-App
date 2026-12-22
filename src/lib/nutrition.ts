/**
 * Pure nutrition math, ingredient normalization, and local date helpers.
 *
 * All proportional scaling derives from an immutable `per100g` density
 * snapshot so inline gram weight edits stay mathematically reversible
 * without compounding rounding errors.
 */

import type {
  AiFoodAnalysisItem,
  BarcodeProduct,
  DailySummary,
  LoggedMeal,
  MacroGoals,
  MacroNutrients,
  MacroProgress,
  MealIngredient,
} from "@/types/nutrition";

/** Upper safety bound for a single ingredient weight input (10 kg). */
export const MAX_INGREDIENT_GRAMS = 10_000;

/**
 * Generates a collision-resistant identifier using the Web Crypto API
 * with a deterministic timestamp/random fallback for restricted contexts.
 */
export function generateId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `ml-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Clamps an arbitrary numeric value to a non-negative finite number.
 * Returns `0` for `NaN`, `Infinity`, or negative inputs.
 */
export function toNonNegativeFinite(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return value;
}

/**
 * Rounds kilocalories to the nearest whole non-negative integer.
 *
 * @example
 * roundCalories(142.6) // 143
 */
export function roundCalories(value: number): number {
  return Math.round(toNonNegativeFinite(value));
}

/**
 * Rounds gram macronutrient values to one decimal place.
 *
 * @example
 * roundMacro(12.349) // 12.3
 */
export function roundMacro(value: number): number {
  return Math.round(toNonNegativeFinite(value) * 10) / 10;
}

/**
 * Scales per-100g reference nutrition to a specific gram weight.
 *
 * Formula:
 * `scaled = per100g * (max(0, grams) / 100)`
 *
 * Calories round to the nearest integer; protein, carbs, and fat round
 * to one decimal place for clean display and consistent totals.
 */
export function scaleMacrosForGrams(
  per100g: MacroNutrients,
  grams: number
): MacroNutrients {
  const safeGrams = Math.min(MAX_INGREDIENT_GRAMS, toNonNegativeFinite(grams));
  const factor = safeGrams / 100;

  return {
    calories: roundCalories(per100g.calories * factor),
    protein_g: roundMacro(per100g.protein_g * factor),
    carbs_g: roundMacro(per100g.carbs_g * factor),
    fat_g: roundMacro(per100g.fat_g * factor),
  };
}

/**
 * Converts a total portion's macros (e.g. an AI estimate for 165g of chicken)
 * into a reusable per-100g density baseline.
 *
 * High precision (4 decimal places) is preserved internally so scaling back
 * to the original weight reproduces the exact original numbers and editing
 * weights repeatedly does not drift.
 *
 * If `portionGrams` is non-positive or invalid, a safe divisor of `100` is used
 * to prevent division-by-zero or exploding nutrient densities.
 */
export function derivePer100gFromPortion(
  macros: MacroNutrients,
  portionGrams: number
): MacroNutrients {
  const safePortion =
    Number.isFinite(portionGrams) && portionGrams > 0 ? portionGrams : 100;
  const multiplier = 100 / safePortion;
  const precision = (val: number): number =>
    Math.round(toNonNegativeFinite(val) * multiplier * 10_000) / 10_000;

  return {
    calories: precision(macros.calories),
    protein_g: precision(macros.protein_g),
    carbs_g: precision(macros.carbs_g),
    fat_g: precision(macros.fat_g),
  };
}

/**
 * Normalizes a barcode-fetched {@link BarcodeProduct} into a unified
 * {@link MealIngredient} scaled to the user's consumed gram weight.
 */
export function createIngredientFromBarcode(
  product: BarcodeProduct,
  grams = 100
): MealIngredient {
  const safeGrams = Math.min(
    MAX_INGREDIENT_GRAMS,
    Math.round(toNonNegativeFinite(grams) * 10) / 10
  );
  const per100g: MacroNutrients = {
    calories: toNonNegativeFinite(product.per100g.calories),
    protein_g: toNonNegativeFinite(product.per100g.protein_g),
    carbs_g: toNonNegativeFinite(product.per100g.carbs_g),
    fat_g: toNonNegativeFinite(product.per100g.fat_g),
  };
  const scaled = scaleMacrosForGrams(per100g, safeGrams);

  return {
    id: generateId(),
    name: product.productName,
    source: "barcode",
    grams: safeGrams,
    per100g,
    ...scaled,
    barcode: product.code,
    brand: product.brand,
    imageUrl: product.imageUrl,
  };
}

/**
 * Normalizes an AI food photo item ({@link AiFoodAnalysisItem}) into the
 * unified {@link MealIngredient} shape while retaining an exact `per100g`
 * baseline for subsequent inline gram adjustments.
 */
export function createIngredientFromAiItem(
  item: AiFoodAnalysisItem
): MealIngredient {
  const safeGrams = Math.min(
    MAX_INGREDIENT_GRAMS,
    Math.max(1, Math.round(toNonNegativeFinite(item.estimated_grams)))
  );
  const initialMacros: MacroNutrients = {
    calories: roundCalories(item.calories),
    protein_g: roundMacro(item.protein_g),
    carbs_g: roundMacro(item.carbs_g),
    fat_g: roundMacro(item.fat_g),
  };
  const per100g = derivePer100gFromPortion(initialMacros, safeGrams);

  return {
    id: generateId(),
    name: item.name.trim() || "Estimated food item",
    source: "ai-photo",
    grams: safeGrams,
    per100g,
    ...initialMacros,
    confidenceNote: item.confidence_note.trim() || undefined,
  };
}

/**
 * Returns a new {@link MealIngredient} with updated gram weight and
 * proportionally recalculated macros derived from `ingredient.per100g`.
 */
export function updateIngredientGrams(
  ingredient: MealIngredient,
  nextGrams: number
): MealIngredient {
  const clamped = Math.min(
    MAX_INGREDIENT_GRAMS,
    Math.round(toNonNegativeFinite(nextGrams) * 10) / 10
  );
  const scaled = scaleMacrosForGrams(ingredient.per100g, clamped);

  return {
    ...ingredient,
    grams: clamped,
    ...scaled,
  };
}

/**
 * Sums calories and macronutrients across a list of ingredients or meals.
 * Rounded once after accumulation to avoid drift across many rows.
 */
export function sumMacros(
  entries: readonly Pick<
    MacroNutrients,
    "calories" | "protein_g" | "carbs_g" | "fat_g"
  >[]
): MacroNutrients {
  let calories = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;

  for (const entry of entries) {
    calories += toNonNegativeFinite(entry.calories);
    protein += toNonNegativeFinite(entry.protein_g);
    carbs += toNonNegativeFinite(entry.carbs_g);
    fat += toNonNegativeFinite(entry.fat_g);
  }

  return {
    calories: roundCalories(calories),
    protein_g: roundMacro(protein),
    carbs_g: roundMacro(carbs),
    fat_g: roundMacro(fat),
  };
}

/**
 * Computes progress metrics for a single nutrient against a target goal.
 */
function buildMacroProgress(
  consumed: number,
  goal: number,
  isCalories: boolean
): MacroProgress {
  const roundFn = isCalories ? roundCalories : roundMacro;
  const safeConsumed = roundFn(consumed);
  const safeGoal = Math.max(0, roundFn(goal));
  const diff = safeGoal - safeConsumed;
  const remaining = diff > 0 ? roundFn(diff) : 0;
  const excess = diff < 0 ? roundFn(Math.abs(diff)) : 0;
  const percent =
    safeGoal > 0 ? Math.min(100, Math.round((safeConsumed / safeGoal) * 1000) / 10) : safeConsumed > 0 ? 100 : 0;

  return {
    consumed: safeConsumed,
    goal: safeGoal,
    remaining,
    excess,
    percent,
    isOver: safeGoal > 0 ? safeConsumed > safeGoal : safeConsumed > 0,
  };
}

/**
 * Aggregates logged meals for a single day against user macro targets.
 */
export function computeDailySummary(
  meals: readonly LoggedMeal[],
  goals: MacroGoals
): DailySummary {
  const totals = sumMacros(meals.map((meal) => meal.totals));

  return {
    calories: buildMacroProgress(totals.calories, goals.calories, true),
    protein_g: buildMacroProgress(totals.protein_g, goals.protein_g, false),
    carbs_g: buildMacroProgress(totals.carbs_g, goals.carbs_g, false),
    fat_g: buildMacroProgress(totals.fat_g, goals.fat_g, false),
  };
}

/**
 * Formats a `Date` into a local calendar key (`YYYY-MM-DD`).
 * Uses local date components rather than `toISOString()` to avoid UTC
 * midnight rollover bugs where evening meals appear on the next day.
 */
export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Shifts a `YYYY-MM-DD` local date key forward or backward by `deltaDays`.
 * Anchors at local noon to stay immune to Daylight Saving Time transitions.
 */
export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [yearStr, monthStr, dayStr] = dateKey.split("-");
  const date = new Date(
    Number(yearStr),
    Number(monthStr) - 1,
    Number(dayStr),
    12,
    0,
    0
  );
  date.setDate(date.getDate() + deltaDays);
  return getLocalDateKey(date);
}

/**
 * Formats a `YYYY-MM-DD` date key as a concise display heading
 * (e.g. `"Today"`, `"Yesterday"`, or `"Mon, Dec 21"`).
 */
export function formatDateHeading(dateKey: string): string {
  const todayKey = getLocalDateKey();
  if (dateKey === todayKey) return "Today";
  if (dateKey === shiftDateKey(todayKey, -1)) return "Yesterday";
  if (dateKey === shiftDateKey(todayKey, 1)) return "Tomorrow";

  const [yearStr, monthStr, dayStr] = dateKey.split("-");
  const date = new Date(
    Number(yearStr),
    Number(monthStr) - 1,
    Number(dayStr),
    12,
    0,
    0
  );
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

/**
 * Formats an ISO-8601 timestamp into a localized short clock time (e.g. `"1:45 PM"`).
 */
export function formatMealTime(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * Estimates total kilocalories from grams of protein, carbs, and fat
 * using Atwater general factors (`4 kcal/g` protein, `4 kcal/g` carbs, `9 kcal/g` fat).
 */
export function calculateCaloriesFromMacros(
  protein_g: number,
  carbs_g: number,
  fat_g: number
): number {
  return roundCalories(
    toNonNegativeFinite(protein_g) * 4 +
      toNonNegativeFinite(carbs_g) * 4 +
      toNonNegativeFinite(fat_g) * 9
  );
}
