/**
 * Shared domain types for MacroLens hybrid nutrition tracking.
 *
 * Both Method A (barcode-scanned packaged foods via Open Food Facts) and
 * Method B (AI food photo estimates via Gemini 2.5 Flash) normalize into
 * the unified {@link MealIngredient} interface so staging, inline gram or
 * piece-count edits, saving, re-logging, and daily dashboard aggregation
 * share one code path.
 */

/** Origin method used to add an ingredient to a meal. */
export type IngredientSource = "barcode" | "ai-photo";

/** Measurement unit supported for every ingredient across MacroLens. */
export type IngredientUnit = "g" | "pieces";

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
 * Unified ingredient record shared by the "Current Meal" staging list,
 * the Saved / Recent Meals picker, and persisted {@link LoggedMeal} rows
 * stored in Supabase (`public.meals.items` JSONB).
 *
 * An immutable {@link per100g} baseline is retained alongside the computed
 * totals so repeated inline gram or piece edits never accumulate floating-point
 * or rounding drift, and temporarily clearing the input to `0` does not erase
 * the item's nutritional density.
 */
export interface MealIngredient {
  /** Unique client-generated identifier (UUID) for React keying and edits. */
  id: string;
  /** Human-readable food or product name. */
  name: string;
  /** Input workflow that created this ingredient. */
  source: IngredientSource;
  /** Active display/editing unit: weight in grams (`"g"`) or countable items (`"pieces"`). */
  unit: IngredientUnit;
  /**
   * Quantity expressed in {@link unit}.
   * Equals `grams` when `unit === "g"`, or the piece count when `unit === "pieces"`.
   */
  quantity: number;
  /**
   * Weight of a single piece/serving in grams.
   * Used to convert `quantity` (when `unit === "pieces"`) into effective {@link grams}
   * and preserved when toggling between `"pieces"` and `"g"`.
   */
  grams_per_piece?: number;
  /**
   * Effective total portion weight in grams (g).
   * Always synchronized as `unit === "pieces" ? quantity * grams_per_piece : quantity`.
   */
  grams: number;
  /**
   * Immutable reference nutrition density per 100g.
   * Used as the source of truth whenever `quantity`, `unit`, or `grams_per_piece` changes.
   */
  per100g: MacroNutrients;
  /** Computed energy in kcal for the current effective {@link grams} weight. */
  calories: number;
  /** Computed protein in grams for the current effective {@link grams} weight. */
  protein_g: number;
  /** Computed carbohydrates in grams for the current effective {@link grams} weight. */
  carbs_g: number;
  /** Computed fat in grams for the current effective {@link grams} weight. */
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
  /**
   * Parsed serving weight in grams (or ml-equivalent) when available from
   * Open Food Facts `serving_quantity` / `serving_size`. Pre-fills `grams_per_piece`.
   */
  servingQuantityGrams?: number;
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
  /** Recommended logging unit: `"pieces"` for countable items, `"g"` for bulk foods. */
  unit: IngredientUnit;
  /** Estimated count in {@link unit} (e.g. `2` eggs or `165` grams of chicken). */
  quantity: number;
  /** Estimated weight per single piece in grams (populated when `unit === "pieces"`). */
  estimated_grams_per_piece?: number;
  /** Visually estimated total edible portion weight in grams (positive number). */
  estimated_grams: number;
  /** Estimated total calories (kcal) for the full portion. */
  calories: number;
  /** Estimated protein (g) for the full portion. */
  protein_g: number;
  /** Estimated carbohydrates (g) for the full portion. */
  carbs_g: number;
  /** Estimated fat (g) for the full portion. */
  fat_g: number;
  /** Brief note covering portion cues, uncertainty, and oil/sauce assumptions. */
  confidence_note: string;
}

/** Top-level JSON payload returned by `POST /api/analyze-food`. */
export interface AiFoodAnalysisResponse {
  /** Array of individual visible food items detected in the photo. */
  items: AiFoodAnalysisItem[];
}

/** A finalized meal persisted in Supabase (`public.meals`). */
export interface LoggedMeal {
  /** Unique meal UUID. */
  id: string;
  /** User-provided or default meal label (e.g. "Post-Workout Lunch"). */
  name: string;
  /** Local calendar date key in `YYYY-MM-DD` format (`logged_date`). */
  dateKey: string;
  /** ISO-8601 timestamp recorded when the meal was saved (`created_at`). */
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
