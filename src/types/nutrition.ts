/**
 * Shared domain types for MacroLens hybrid nutrition tracking.
 *
 * Both Method A (barcode-scanned packaged foods via Open Food Facts) and
 * Method B (AI food photo estimates via Gemini 2.5 Flash) normalize into
 * the unified {@link MealIngredient} interface so staging, inline gram edits,
 * saving, and daily dashboard aggregation share one code path.
 */

/** Origin method used to add an ingredient to a meal. */
export type IngredientSource = "barcode" | "ai-photo";

/** Core energy and macronutrient values expressed in kilocalories and grams. */
export interface MacroNutrients {
  /** Energy content in kilocalories (kcal). */
  calories: number;
  /** Protein content in grams (g). */
  protein_g: number;
  /** Total carbohydrate content in grams (g). */
  carbs_g: number;
  /** Total fat content in grams (g). */
  fat_g: number;
}

/**
 * Unified ingredient record shared by both the "Current Meal" staging list
 * and persisted {@link LoggedMeal} entries.
 *
 * An immutable {@link per100g} baseline is retained alongside the computed
 * totals so repeated inline gram edits never accumulate floating-point or
 * rounding drift, and clearing the weight field to `0` temporarily does not
 * erase the item's nutritional density.
 */
export interface MealIngredient {
  /** Unique client-generated identifier for React keying and edits. */
  id: string;
  /** Human-readable food or product name. */
  name: string;
  /** Input workflow that created this ingredient. */
  source: IngredientSource;
  /** Current portion weight in grams (g). */
  grams: number;
  /**
   * Immutable reference nutrition density per 100g.
   * Used as the source of truth whenever `grams` changes.
   */
  per100g: MacroNutrients;
  /** Computed energy in kcal for the current `grams` weight. */
  calories: number;
  /** Computed protein in grams for the current `grams` weight. */
  protein_g: number;
  /** Computed carbohydrates in grams for the current `grams` weight. */
  carbs_g: number;
  /** Computed fat in grams for the current `grams` weight. */
  fat_g: number;
  /** Original EAN/UPC barcode number (present for `barcode` items). */
  barcode?: string;
  /** Brand or manufacturer name (optional, usually from Open Food Facts). */
  brand?: string;
  /** Thumbnail image URL for packaged products (Open Food Facts). */
  imageUrl?: string;
  /** Estimation note or oil/sauce assumption (present for `ai-photo` items). */
  confidenceNote?: string;
}

/**
 * Normalized product payload returned by `GET /api/barcode/[code]`
 * after fetching from the public Open Food Facts API v2.
 */
export interface BarcodeProduct {
  /** Sanitized numeric barcode string (EAN-8, UPC-A, EAN-13, or GTIN-14). */
  code: string;
  /** Cleaned display name with normalized whitespace. */
  productName: string;
  /** Optional brand label from Open Food Facts. */
  brand?: string;
  /** Optional serving size label (e.g. "30 g" or "1 cup"). */
  servingSize?: string;
  /** Optional small front-of-pack product image URL. */
  imageUrl?: string;
  /** Reference nutrition density per 100g (or 100ml for beverages). */
  per100g: MacroNutrients;
  /**
   * True if Open Food Facts provided at least one macro or calorie field.
   * False warns the user that crowdsourced nutrition data is incomplete.
   */
  hasNutritionData: boolean;
}

/**
 * Exact item shape returned by Gemini 2.5 Flash Structured Outputs
 * via `POST /api/analyze-food`.
 *
 * Field names intentionally stay in snake_case to match the API schema contract.
 */
export interface AiFoodAnalysisItem {
  /** Specific name of the identified food component. */
  name: string;
  /** Visually estimated portion weight in grams (positive number). */
  estimated_grams: number;
  /** Estimated total calories (kcal) for `estimated_grams`. */
  calories: number;
  /** Estimated protein (g) for `estimated_grams`. */
  protein_g: number;
  /** Estimated carbohydrates (g) for `estimated_grams`. */
  carbs_g: number;
  /** Estimated fat (g) for `estimated_grams`. */
  fat_g: number;
  /** Brief note covering portion cues, uncertainty, and oil/sauce assumptions. */
  confidence_note: string;
}

/** Top-level JSON payload returned by `POST /api/analyze-food`. */
export interface AiFoodAnalysisResponse {
  /** Array of individual visible food items detected in the photo. */
  items: AiFoodAnalysisItem[];
}

/** A finalized meal persisted in the storage repository. */
export interface LoggedMeal {
  /** Unique meal identifier. */
  id: string;
  /** User-provided or default meal label (e.g. "Post-Workout Lunch"). */
  name: string;
  /** Local calendar date key in `YYYY-MM-DD` format. */
  dateKey: string;
  /** ISO-8601 timestamp recorded when the meal was saved. */
  createdAt: string;
  /** Ordered list of barcode and/or AI-estimated ingredients in this meal. */
  ingredients: MealIngredient[];
  /** Precomputed sum of calories and macros across all ingredients. */
  totals: MacroNutrients;
}

/** Daily target values for calories and macronutrients. */
export type MacroGoals = MacroNutrients;

/** Progress metrics for a single nutrient against its daily goal. */
export interface MacroProgress {
  /** Total amount logged for the selected date. */
  consumed: number;
  /** Target daily goal configured by the user. */
  goal: number;
  /** Remaining amount until target is reached (`>= 0`). */
  remaining: number;
  /** Amount exceeding target (`0` when at or under goal). */
  excess: number;
  /** Progress bar fill percentage clamped to `[0, 100]`. */
  percent: number;
  /** True when `consumed` strictly exceeds `goal`. */
  isOver: boolean;
}

/** Complete daily nutrition rollup powering the Daily Summary Dashboard. */
export interface DailySummary {
  calories: MacroProgress;
  protein_g: MacroProgress;
  carbs_g: MacroProgress;
  fat_g: MacroProgress;
}

/** Standardized JSON error body returned by MacroLens API routes. */
export interface ApiErrorResponse {
  /** User-friendly summary message suitable for inline display. */
  error: string;
  /** Optional safe diagnostic detail (never contains secrets or stack traces). */
  details?: string;
}
