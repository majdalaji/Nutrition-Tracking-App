/**
 * Pure nutrition math, dual-unit (`g` / `pieces`) ingredient normalization,
 * and local calendar date helpers.
 *
 * All proportional scaling derives from an immutable `per100g` density
 * snapshot so inline gram weight, piece count, or weight-per-piece edits stay
 * mathematically reversible without compounding rounding errors.
 */

import type {
  AiFoodAnalysisItem,
  BarcodeProduct,
  DailySummary,
  IngredientUnit,
  LoggedMeal,
  MacroGoals,
  MacroNutrients,
  MacroProgress,
  MealIngredient,
} from "@/types/nutrition";

/** Upper safety bound for a single ingredient weight input (10 kg). */
export const MAX_INGREDIENT_GRAMS = 10_000;

/** Upper safety bound for countable ingredient pieces. */
export const MAX_INGREDIENT_PIECES = 1_000;

/** Fallback weight per piece (g) when converting a gram-only item to pieces. */
export const DEFAULT_GRAMS_PER_PIECE = 50;

/** Options accepted by {@link createIngredientFromBarcode}. */
export interface BarcodeIngredientOptions {
  /** Active display unit (`"g"` default or `"pieces"`). */
  unit?: IngredientUnit;
  /** Quantity in the chosen `unit` (defaults to `100` for `"g"`, `1` for `"pieces"`). */
  quantity?: number;
  /** Weight of a single piece/serving in grams (defaults to product serving size). */
  gramsPerPiece?: number;
}

/**
 * Generates an RFC 4122 v4 UUID using the Web Crypto API, with a compliant
 * UUID fallback so PostgreSQL `uuid` primary keys always accept generated IDs.
 */
export function generateId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const rand = (Math.random() * 16) | 0;
    const value = char === "x" ? rand : (rand & 0x3) | 0x8;
    return value.toString(16);
  });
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
 * Rounds and bounds an ingredient quantity according to its unit.
 * Uses 1 decimal place for grams (`[0, 10000]`) and 2 decimal places for
 * pieces (`[0, 1000]`) so fractional counts like `0.5` or `1.25` stay clean.
 */
export function roundQuantity(value: number, unit: IngredientUnit): number {
  const safe = toNonNegativeFinite(value);
  if (unit === "pieces") {
    return Math.min(MAX_INGREDIENT_PIECES, Math.round(safe * 100) / 100);
  }
  return Math.min(MAX_INGREDIENT_GRAMS, Math.round(safe * 10) / 10);
}

/**
 * Computes the effective total portion weight in grams from a unit, quantity,
 * and optional weight per piece.
 */
export function computeEffectiveGrams(
  unit: IngredientUnit,
  quantity: number,
  gramsPerPiece?: number
): number {
  const safeQty = roundQuantity(quantity, unit);
  if (unit === "pieces") {
    const safeUnitWeight =
      gramsPerPiece !== undefined && Number.isFinite(gramsPerPiece) && gramsPerPiece > 0
        ? Math.min(MAX_INGREDIENT_GRAMS, gramsPerPiece)
        : 0;
    return Math.min(MAX_INGREDIENT_GRAMS, roundMacro(safeQty * safeUnitWeight));
  }
  return Math.min(MAX_INGREDIENT_GRAMS, roundMacro(safeQty));
}

/** Formats a numeric value without unnecessary trailing zeroes. */
function formatCompactNumber(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return String(Math.round(value * 100) / 100);
}

/**
 * Formats an ingredient's portion cleanly for UI lists and pills.
 *
 * @example
 * formatIngredientPortion({ unit: "pieces", quantity: 2, grams: 100, ... }) // "2 pcs · 100g"
 * formatIngredientPortion({ unit: "pieces", quantity: 1, grams: 50, ... })  // "1 pc · 50g"
 * formatIngredientPortion({ unit: "g", quantity: 165, grams: 165, ... })    // "165g"
 */
export function formatIngredientPortion(
  ingredient: Pick<MealIngredient, "unit" | "quantity" | "grams">
): string {
  if (ingredient.unit === "pieces") {
    const qtyLabel = formatCompactNumber(ingredient.quantity);
    const unitLabel = ingredient.quantity === 1 ? "pc" : "pcs";
    return `${qtyLabel} ${unitLabel} · ${formatCompactNumber(roundMacro(ingredient.grams))}g`;
  }
  return `${formatCompactNumber(roundMacro(ingredient.grams))}g`;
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
 * Converts a total portion's macros (e.g. an AI estimate for 2 eggs / 100g)
 * into a reusable per-100g density baseline.
 *
 * High precision (4 decimal places) is preserved internally so scaling back
 * to the original quantity reproduces the exact original numbers and editing
 * quantities repeatedly does not drift.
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
 * Safely normalizes an arbitrary persisted ingredient object (such as a row
 * from `public.meals.items` JSONB or legacy local drafts missing `unit` and
 * `quantity`) into a valid {@link MealIngredient}.
 *
 * Returns `null` when essential fields (`id`, `name`, `per100g`) are missing.
 */
export function normalizeMealIngredient(raw: unknown): MealIngredient | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as Record<string, unknown>;

  if (typeof candidate.id !== "string" || typeof candidate.name !== "string") {
    return null;
  }

  const rawPer100g = candidate.per100g as Record<string, unknown> | undefined;
  if (!rawPer100g || typeof rawPer100g !== "object") {
    return null;
  }

  const per100g: MacroNutrients = {
    calories: toNonNegativeFinite(Number(rawPer100g.calories)),
    protein_g: toNonNegativeFinite(Number(rawPer100g.protein_g)),
    carbs_g: toNonNegativeFinite(Number(rawPer100g.carbs_g)),
    fat_g: toNonNegativeFinite(Number(rawPer100g.fat_g)),
  };

  const source = candidate.source === "ai-photo" ? "ai-photo" : "barcode";
  const rawGrams = toNonNegativeFinite(Number(candidate.grams));
  const rawGpp = Number(candidate.grams_per_piece);
  const gramsPerPiece =
    Number.isFinite(rawGpp) && rawGpp > 0
      ? Math.min(MAX_INGREDIENT_GRAMS, roundMacro(rawGpp))
      : undefined;

  const unit: IngredientUnit =
    candidate.unit === "pieces" && (gramsPerPiece !== undefined || rawGrams > 0)
      ? "pieces"
      : "g";

  const rawQuantity = Number(candidate.quantity);
  let resolvedGpp = gramsPerPiece;
  let quantity: number;

  if (unit === "pieces") {
    quantity =
      Number.isFinite(rawQuantity) && rawQuantity >= 0
        ? roundQuantity(rawQuantity, "pieces")
        : 1;
    if (resolvedGpp === undefined) {
      resolvedGpp =
        quantity > 0 && rawGrams > 0
          ? roundMacro(rawGrams / quantity)
          : DEFAULT_GRAMS_PER_PIECE;
    }
  } else {
    quantity =
      Number.isFinite(rawQuantity) && rawQuantity >= 0
        ? roundQuantity(rawQuantity, "g")
        : roundQuantity(rawGrams, "g");
  }

  const grams = computeEffectiveGrams(unit, quantity, resolvedGpp);
  const scaled = scaleMacrosForGrams(per100g, grams);

  return {
    id: candidate.id,
    name: candidate.name.trim() || "Unnamed item",
    source,
    unit,
    quantity,
    ...(resolvedGpp !== undefined ? { grams_per_piece: resolvedGpp } : {}),
    grams,
    per100g,
    ...scaled,
    ...(typeof candidate.barcode === "string" ? { barcode: candidate.barcode } : {}),
    ...(typeof candidate.brand === "string" ? { brand: candidate.brand } : {}),
    ...(typeof candidate.imageUrl === "string" ? { imageUrl: candidate.imageUrl } : {}),
    ...(typeof candidate.confidenceNote === "string"
      ? { confidenceNote: candidate.confidenceNote }
      : {}),
  };
}

/**
 * Clones a list of ingredients with fresh UUIDs while preserving every unit,
 * piece count, `grams_per_piece`, `grams`, and `per100g` density baseline.
 * Useful when re-logging or loading a Saved / Recent meal into the staging list.
 */
export function cloneIngredientsForStaging(
  ingredients: readonly MealIngredient[]
): MealIngredient[] {
  return ingredients.map((item) => ({
    ...item,
    id: generateId(),
    per100g: { ...item.per100g },
  }));
}

/**
 * Normalizes a barcode-fetched {@link BarcodeProduct} into a unified
 * {@link MealIngredient} scaled to the user's consumed grams or piece count.
 *
 * Accepts either a plain gram weight number (legacy convenience overload) or
 * a {@link BarcodeIngredientOptions} object supporting `"g"` and `"pieces"`.
 */
export function createIngredientFromBarcode(
  product: BarcodeProduct,
  gramsOrOptions: number | BarcodeIngredientOptions = 100
): MealIngredient {
  const options: BarcodeIngredientOptions =
    typeof gramsOrOptions === "number"
      ? { unit: "g", quantity: gramsOrOptions }
      : gramsOrOptions;

  const rawGpp = options.gramsPerPiece ?? product.servingQuantityGrams;
  const resolvedGpp =
    rawGpp !== undefined && Number.isFinite(rawGpp) && rawGpp > 0
      ? Math.min(MAX_INGREDIENT_GRAMS, roundMacro(rawGpp))
      : undefined;

  const unit: IngredientUnit = options.unit === "pieces" ? "pieces" : "g";
  const effectiveGpp =
    unit === "pieces" ? resolvedGpp ?? DEFAULT_GRAMS_PER_PIECE : resolvedGpp;

  const defaultQty = unit === "pieces" ? 1 : 100;
  const quantity = roundQuantity(options.quantity ?? defaultQty, unit);
  const grams = computeEffectiveGrams(unit, quantity, effectiveGpp);

  const per100g: MacroNutrients = {
    calories: toNonNegativeFinite(product.per100g.calories),
    protein_g: toNonNegativeFinite(product.per100g.protein_g),
    carbs_g: toNonNegativeFinite(product.per100g.carbs_g),
    fat_g: toNonNegativeFinite(product.per100g.fat_g),
  };
  const scaled = scaleMacrosForGrams(per100g, grams);

  return {
    id: generateId(),
    name: product.productName,
    source: "barcode",
    unit,
    quantity,
    ...(effectiveGpp !== undefined ? { grams_per_piece: effectiveGpp } : {}),
    grams,
    per100g,
    ...scaled,
    barcode: product.code,
    brand: product.brand,
    imageUrl: product.imageUrl,
  };
}

/**
 * Normalizes an AI food photo item ({@link AiFoodAnalysisItem}) into the
 * unified {@link MealIngredient} shape while honoring piece counts when
 * Gemini detects discrete countable foods (eggs, bread slices, bananas, etc.).
 */
export function createIngredientFromAiItem(
  item: AiFoodAnalysisItem
): MealIngredient {
  const unit: IngredientUnit = item.unit === "pieces" ? "pieces" : "g";

  let quantity: number;
  let gramsPerPiece: number | undefined;
  let effectiveGrams: number;

  if (unit === "pieces") {
    quantity = Math.max(
      0.25,
      roundQuantity(item.quantity > 0 ? item.quantity : 1, "pieces")
    );
    const providedGpp = Number(item.estimated_grams_per_piece);
    if (Number.isFinite(providedGpp) && providedGpp > 0) {
      gramsPerPiece = Math.min(MAX_INGREDIENT_GRAMS, roundMacro(providedGpp));
    } else if (Number.isFinite(item.estimated_grams) && item.estimated_grams > 0) {
      gramsPerPiece = Math.min(
        MAX_INGREDIENT_GRAMS,
        Math.max(1, roundMacro(item.estimated_grams / quantity))
      );
    } else {
      gramsPerPiece = DEFAULT_GRAMS_PER_PIECE;
    }
    effectiveGrams = Math.max(
      1,
      computeEffectiveGrams("pieces", quantity, gramsPerPiece)
    );
  } else {
    const rawGrams =
      Number.isFinite(item.estimated_grams) && item.estimated_grams > 0
        ? item.estimated_grams
        : Number.isFinite(item.quantity) && item.quantity > 0
          ? item.quantity
          : 100;
    effectiveGrams = Math.min(MAX_INGREDIENT_GRAMS, Math.max(1, Math.round(rawGrams)));
    quantity = effectiveGrams;
    const providedGpp = Number(item.estimated_grams_per_piece);
    if (Number.isFinite(providedGpp) && providedGpp > 0) {
      gramsPerPiece = Math.min(MAX_INGREDIENT_GRAMS, roundMacro(providedGpp));
    }
  }

  const initialMacros: MacroNutrients = {
    calories: roundCalories(item.calories),
    protein_g: roundMacro(item.protein_g),
    carbs_g: roundMacro(item.carbs_g),
    fat_g: roundMacro(item.fat_g),
  };
  const per100g = derivePer100gFromPortion(initialMacros, effectiveGrams);

  return {
    id: generateId(),
    name: item.name.trim() || "Estimated food item",
    source: "ai-photo",
    unit,
    quantity,
    ...(gramsPerPiece !== undefined ? { grams_per_piece: gramsPerPiece } : {}),
    grams: effectiveGrams,
    per100g,
    ...initialMacros,
    confidenceNote: item.confidence_note.trim() || undefined,
  };
}

/**
 * Returns a new {@link MealIngredient} with updated `quantity` (in its current
 * {@link MealIngredient.unit}) and proportionally recalculated macros.
 */
export function updateIngredientQuantity(
  ingredient: MealIngredient,
  nextQuantity: number
): MealIngredient {
  const quantity = roundQuantity(nextQuantity, ingredient.unit);
  const grams = computeEffectiveGrams(
    ingredient.unit,
    quantity,
    ingredient.grams_per_piece
  );
  const scaled = scaleMacrosForGrams(ingredient.per100g, grams);

  return {
    ...ingredient,
    quantity,
    grams,
    ...scaled,
  };
}

/**
 * Returns a new {@link MealIngredient} switched to `nextUnit` (`"g"` or `"pieces"`).
 *
 * - Switching `"pieces" -> "g"` preserves `grams_per_piece` and sets `quantity`
 *   to the current effective gram weight so macros stay unchanged.
 * - Switching `"g" -> "pieces"` reuses `grams_per_piece` if already set (computing
 *   the equivalent piece count rounded to 2 decimals); otherwise initializes
 *   `grams_per_piece` to the current gram weight (or `DEFAULT_GRAMS_PER_PIECE`
 *   if zero) with `quantity = 1` so macros remain continuous until edited.
 */
export function updateIngredientUnit(
  ingredient: MealIngredient,
  nextUnit: IngredientUnit
): MealIngredient {
  if (ingredient.unit === nextUnit) {
    return ingredient;
  }

  if (nextUnit === "g") {
    const nextGrams = roundQuantity(ingredient.grams, "g");
    const scaled = scaleMacrosForGrams(ingredient.per100g, nextGrams);
    return {
      ...ingredient,
      unit: "g",
      quantity: nextGrams,
      grams: nextGrams,
      ...scaled,
    };
  }

  // Switching to "pieces"
  const existingGpp =
    ingredient.grams_per_piece !== undefined && ingredient.grams_per_piece > 0
      ? ingredient.grams_per_piece
      : undefined;

  const gramsPerPiece =
    existingGpp ??
    (ingredient.grams > 0 ? roundMacro(ingredient.grams) : DEFAULT_GRAMS_PER_PIECE);

  const quantity =
    existingGpp !== undefined && ingredient.grams > 0
      ? Math.max(0.25, roundQuantity(ingredient.grams / existingGpp, "pieces"))
      : 1;

  const grams = computeEffectiveGrams("pieces", quantity, gramsPerPiece);
  const scaled = scaleMacrosForGrams(ingredient.per100g, grams);

  return {
    ...ingredient,
    unit: "pieces",
    quantity,
    grams_per_piece: gramsPerPiece,
    grams,
    ...scaled,
  };
}

/**
 * Returns a new {@link MealIngredient} with an updated `grams_per_piece` value.
 * When `unit === "pieces"`, effective `grams` and all macros recalculate immediately.
 */
export function updateIngredientGramsPerPiece(
  ingredient: MealIngredient,
  nextGramsPerPiece: number
): MealIngredient {
  const safeGpp = Math.min(
    MAX_INGREDIENT_GRAMS,
    roundMacro(toNonNegativeFinite(nextGramsPerPiece))
  );
  const grams =
    ingredient.unit === "pieces"
      ? computeEffectiveGrams("pieces", ingredient.quantity, safeGpp)
      : ingredient.grams;
  const scaled = scaleMacrosForGrams(ingredient.per100g, grams);

  return {
    ...ingredient,
    grams_per_piece: safeGpp > 0 ? safeGpp : 0,
    grams,
    ...scaled,
  };
}

/**
 * Returns a new {@link MealIngredient} with updated gram weight in `"g"` mode
 * and proportionally recalculated macros derived from `ingredient.per100g`.
 */
export function updateIngredientGrams(
  ingredient: MealIngredient,
  nextGrams: number
): MealIngredient {
  const clamped = roundQuantity(nextGrams, "g");
  const scaled = scaleMacrosForGrams(ingredient.per100g, clamped);

  return {
    ...ingredient,
    unit: "g",
    quantity: clamped,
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
    safeGoal > 0
      ? Math.min(100, Math.round((safeConsumed / safeGoal) * 1000) / 10)
      : safeConsumed > 0
        ? 100
        : 0;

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
