/**
 * Server-side client for the public Open Food Facts API v2.
 *
 * Fetches packaged product metadata, per-100g nutrition values, and
 * serving size weights (`serving_quantity`) for EAN-8, UPC-A, EAN-13,
 * and GTIN-14 barcodes.
 *
 * API docs: https://openfoodfacts.github.io/openfoodfacts-server/api/
 */

import { roundCalories, roundMacro } from "@/lib/nutrition";
import type { BarcodeProduct } from "@/types/nutrition";

/** Base endpoint for Open Food Facts API v2 product lookups. */
const OPEN_FOOD_FACTS_API_BASE = "https://world.openfoodfacts.org/api/v2/product";

/**
 * Subset of fields requested from Open Food Facts to minimize payload size
 * and speed up mobile responses.
 */
const REQUESTED_FIELDS = [
  "code",
  "product_name",
  "product_name_en",
  "generic_name",
  "brands",
  "serving_size",
  "serving_quantity",
  "serving_quantity_unit",
  "quantity",
  "image_front_small_url",
  "nutriments",
].join(",");

/** Conversion factor from kilojoules (kJ) to kilocalories (kcal). */
const KJ_PER_KCAL = 4.184;

/** Conversion factor from avoirdupois ounces (oz) to grams (g). */
const GRAMS_PER_OUNCE = 28.3495;

/** Descriptive User-Agent requested by Open Food Facts API guidelines. */
const USER_AGENT = "MacroLens/1.0 (Personal Fitness Nutrition Tracker)";

/** Typed subset of the Open Food Facts API v2 response payload. */
interface OpenFoodFactsApiResponse {
  status?: number;
  code?: string;
  product?: {
    code?: string;
    product_name?: string;
    product_name_en?: string;
    generic_name?: string;
    brands?: string;
    serving_size?: string;
    serving_quantity?: number | string | null;
    serving_quantity_unit?: string | null;
    quantity?: string;
    image_front_small_url?: string;
    nutriments?: Record<string, unknown>;
  };
}

/**
 * Removes whitespace, hyphens, and invisible formatting characters
 * from a scanned or manually typed barcode string.
 */
export function sanitizeBarcode(rawCode: string): string {
  return rawCode.replace(/[\s-]+/g, "").trim();
}

/**
 * Validates that a sanitized barcode contains between 8 and 14 ASCII digits,
 * covering EAN-8, UPC-A (12), EAN-13 (13), and GTIN-14 formats.
 */
export function isValidBarcode(code: string): boolean {
  return /^\d{8,14}$/.test(code);
}

/** Collapses embedded tabs/newlines (common in crowdsourced product names). */
function normalizeText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const cleaned = value.replace(/\s+/g, " ").trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

/** Extracts a finite non-negative numeric value from an Open Food Facts field. */
function parseNutrientNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return value;
  }
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value.replace(",", "."));
    if (Number.isFinite(parsed) && parsed >= 0) {
      return parsed;
    }
  }
  return null;
}

/** Converts a numeric value plus unit label into grams (or ml-equivalent). */
function convertServingToGrams(amount: number, rawUnit?: string | null): number | null {
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const unit = (rawUnit ?? "g").trim().toLowerCase();

  if (unit === "" || unit === "g" || unit === "gr" || unit === "gram" || unit === "grams" || unit === "ml") {
    return roundMacro(amount);
  }
  if (unit === "kg" || unit === "l") {
    return roundMacro(amount * 1000);
  }
  if (unit === "mg") {
    return roundMacro(amount / 1000);
  }
  if (unit === "oz") {
    return roundMacro(amount * GRAMS_PER_OUNCE);
  }
  return null;
}

/**
 * Resolves a product's serving weight in grams from Open Food Facts metadata.
 *
 * Resolution order:
 * 1. Explicit numeric `serving_quantity` converted via `serving_quantity_unit` (defaults to `g`).
 * 2. Conservative regex fallback against `serving_size` (e.g. `"0.5 cup dry (40 g)"` or `"30g"`).
 *
 * Returns `undefined` when Open Food Facts does not provide a usable gram/ml serving size.
 */
export function parseServingQuantityGrams(
  servingQuantity: unknown,
  servingUnit?: string | null,
  servingSize?: string | null
): number | undefined {
  const numeric = parseNutrientNumber(servingQuantity);
  if (numeric !== null && numeric > 0) {
    const converted = convertServingToGrams(numeric, servingUnit);
    if (converted !== null && converted > 0) {
      return converted;
    }
  }

  if (typeof servingSize === "string" && servingSize.trim().length > 0) {
    // Prefer parenthesized metric weights like "(40 g)" or "(100 ml)" first.
    const parenMatch = servingSize.match(
      /\(\s*(\d+(?:[.,]\d+)?)\s*(g|gr|grams?|ml|kg|l|mg|oz)\b\s*\)/i
    );
    const plainMatch =
      parenMatch ??
      servingSize.match(/(\d+(?:[.,]\d+)?)\s*(g|gr|grams?|ml|kg|l|mg|oz)\b/i);

    if (plainMatch) {
      const value = Number(plainMatch[1].replace(",", "."));
      const converted = convertServingToGrams(value, plainMatch[2]);
      if (converted !== null && converted > 0) {
        return converted;
      }
    }
  }

  return undefined;
}

/** Validates an upstream image URL before forwarding it to the client. */
function normalizeImageUrl(value: unknown): string | undefined {
  const cleaned = normalizeText(value);
  if (!cleaned) return undefined;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === "https:") {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

/**
 * Fetches and normalizes packaged food nutrition for a validated barcode.
 *
 * Returns `null` when Open Food Facts reports the product does not exist.
 * Throws an `Error` on upstream HTTP failures (5xx/429) or network timeouts.
 *
 * Fallback logic for energy:
 * 1. `nutriments["energy-kcal_100g"]` (preferred exact per-100g kcal)
 * 2. `nutriments["energy-kcal"]`
 * 3. `nutriments["energy-kj_100g"] / 4.184` (convert kJ to kcal when only kJ exists)
 */
export async function fetchProductByBarcode(
  code: string
): Promise<BarcodeProduct | null> {
  const url = `${OPEN_FOOD_FACTS_API_BASE}/${encodeURIComponent(code)}.json?fields=${REQUESTED_FIELDS}`;

  const response = await fetch(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
      "User-Agent": USER_AGENT,
    },
    signal: AbortSignal.timeout(10_000),
    next: { revalidate: 3600 },
  });

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error(`Open Food Facts returned HTTP ${response.status}.`);
  }

  const data = (await response.json()) as OpenFoodFactsApiResponse;

  if (data.status === 0 || !data.product) {
    return null;
  }

  const { product } = data;
  const nutriments = product.nutriments ?? {};

  const kcalRaw =
    parseNutrientNumber(nutriments["energy-kcal_100g"]) ??
    parseNutrientNumber(nutriments["energy-kcal"]);
  const kjRaw = parseNutrientNumber(nutriments["energy-kj_100g"]);
  const resolvedKcal =
    kcalRaw !== null ? kcalRaw : kjRaw !== null ? kjRaw / KJ_PER_KCAL : null;

  const proteinRaw = parseNutrientNumber(nutriments["proteins_100g"]);
  const carbsRaw = parseNutrientNumber(nutriments["carbohydrates_100g"]);
  const fatRaw = parseNutrientNumber(nutriments["fat_100g"]);

  const hasNutritionData =
    resolvedKcal !== null ||
    proteinRaw !== null ||
    carbsRaw !== null ||
    fatRaw !== null;

  const productName =
    normalizeText(product.product_name) ??
    normalizeText(product.product_name_en) ??
    normalizeText(product.generic_name) ??
    `Packaged Item (${code})`;

  const servingSizeText = normalizeText(product.serving_size);
  const servingQuantityGrams = parseServingQuantityGrams(
    product.serving_quantity,
    product.serving_quantity_unit,
    servingSizeText
  );

  return {
    code: normalizeText(product.code) ?? code,
    productName,
    brand: normalizeText(product.brands),
    servingSize: servingSizeText ?? normalizeText(product.quantity),
    ...(servingQuantityGrams !== undefined ? { servingQuantityGrams } : {}),
    imageUrl: normalizeImageUrl(product.image_front_small_url),
    per100g: {
      calories: resolvedKcal !== null ? roundCalories(resolvedKcal) : 0,
      protein_g: proteinRaw !== null ? roundMacro(proteinRaw) : 0,
      carbs_g: carbsRaw !== null ? roundMacro(carbsRaw) : 0,
      fat_g: fatRaw !== null ? roundMacro(fatRaw) : 0,
    },
    hasNutritionData,
  };
}
