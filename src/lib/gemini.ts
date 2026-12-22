/**
 * Server-side Gemini 2.5 Flash vision nutrition estimator using `@google/genai`.
 *
 * Uses Gemini Structured Outputs (`responseMimeType: "application/json"` +
 * `responseSchema`) so responses strictly conform to {@link AiFoodAnalysisResponse}
 * without brittle markdown stripping or free-form regex parsing.
 *
 * Security: `process.env.GEMINI_API_KEY` is read exclusively on the server and
 * must never be prefixed with `NEXT_PUBLIC_`.
 */

import { GoogleGenAI, Type, type Schema } from "@google/genai";

import { roundCalories, roundMacro, toNonNegativeFinite } from "@/lib/nutrition";
import type {
  AiFoodAnalysisItem,
  AiFoodAnalysisResponse,
} from "@/types/nutrition";

/**
 * Primary Gemini model identifier requested for food photo estimation.
 * Newer Gemini API keys may return HTTP 404 for `gemini-2.5-flash`; when no
 * explicit `GEMINI_MODEL` override is set, {@link analyzeFoodPhoto} falls back
 * automatically to {@link FALLBACK_GEMINI_MODELS}.
 */
const PRIMARY_GEMINI_MODEL = "gemini-2.5-flash";

/** Fallback models tried in order when `gemini-2.5-flash` returns HTTP 404. */
const FALLBACK_GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3-flash-preview",
] as const;

/** Process-local cache of the first model that succeeded after a 404 fallback. */
let cachedWorkingModel: string | null = null;

/** Maximum permitted raw image byte size (6 MB). */
export const MAX_IMAGE_BYTES = 6 * 1024 * 1024;

/** Allowed MIME types for uploaded meal photos. */
export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
]);

/**
 * Thrown when `GEMINI_API_KEY` is missing or empty in the server environment.
 */
export class GeminiConfigError extends Error {
  constructor(message = "GEMINI_API_KEY is not configured on the server.") {
    super(message);
    this.name = "GeminiConfigError";
  }
}

/**
 * Sports-nutritionist system prompt guiding Gemini 2.5 Flash portion estimation.
 *
 * Intentionally omits duplicated JSON schema text so the model follows the
 * formal `responseSchema` without conflicting format instructions.
 */
const SPORTS_NUTRITIONIST_SYSTEM_PROMPT = `You are a Board-Certified Specialist in Sports Dietetics (CSSD) helping an athlete log meals accurately from photos.

Analyze the provided photo carefully and follow these guidelines:
1. Identify each distinct, individually visible food component on the plate, bowl, or container (for example: separate chicken breast, cooked rice, steamed broccoli, and sliced avocado rather than collapsing everything into one generic dish).
2. Estimate realistic edible portion weights in grams using visual cues such as standard dinner plate diameters (~26 cm), bowl depth, utensil dimensions, slice counts, and relative proportions. Avoid rounding everything to 100g unless the portion genuinely looks ~100g.
3. Explicitly account for likely cooking oils, butter, glazes, marinades, salad dressings, and sauces. If oil sheen, sauce pools, dressing, or butter are visible—or standard for the cooking method (pan-seared, roasted, sautéed, stir-fried)—either add them as a dedicated line item (e.g., "Cooking olive oil (estimated)") or clearly include them in the item's calories/fat and state the assumption inside confidence_note.
4. Keep macronutrients internally consistent with energy (approximately 4 kcal per g protein, 4 kcal per g carbs, and 9 kcal per g fat), reflecting standard cooked USDA nutrition profiles unless the food clearly looks raw or dry.
5. In confidence_note, write one concise sentence mentioning visual scale cues, cooking fat/sauce assumptions, and uncertainty (e.g., hidden oil, bone/skin weight, or depth).
6. If the user provides optional meal context notes (e.g., "1 tbsp olive oil", "half portion"), treat those details as helpful corrections.
7. If the image does not clearly contain edible food or beverages, return an empty items array.`;

/**
 * Formal Gemini Structured Output schema enforcing the exact JSON contract:
 *
 * ```json
 * {
 *   "items": [
 *     {
 *       "name": "string",
 *       "estimated_grams": "number",
 *       "calories": "number",
 *       "protein_g": "number",
 *       "carbs_g": "number",
 *       "fat_g": "number",
 *       "confidence_note": "string"
 *     }
 *   ]
 * }
 * ```
 */
const FOOD_ANALYSIS_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    items: {
      type: Type.ARRAY,
      description:
        "List of individual visible food items, sauces, and estimated cooking oils identified in the meal photo.",
      items: {
        type: Type.OBJECT,
        properties: {
          name: {
            type: Type.STRING,
            description: "Specific food component name (include preparation method, e.g. 'Grilled chicken breast').",
          },
          estimated_grams: {
            type: Type.NUMBER,
            description: "Estimated edible portion weight in grams (positive number).",
          },
          calories: {
            type: Type.NUMBER,
            description: "Estimated energy in kilocalories (kcal) for estimated_grams.",
          },
          protein_g: {
            type: Type.NUMBER,
            description: "Estimated protein in grams for estimated_grams.",
          },
          carbs_g: {
            type: Type.NUMBER,
            description: "Estimated carbohydrates in grams for estimated_grams.",
          },
          fat_g: {
            type: Type.NUMBER,
            description: "Estimated fat in grams for estimated_grams.",
          },
          confidence_note: {
            type: Type.STRING,
            description: "Concise explanation of portion cues, oil/sauce assumptions, and estimation uncertainty.",
          },
        },
        required: [
          "name",
          "estimated_grams",
          "calories",
          "protein_g",
          "carbs_g",
          "fat_g",
          "confidence_note",
        ],
      },
    },
  },
  required: ["items"],
};

/** Input parameters for {@link analyzeFoodPhoto}. */
export interface AnalyzeFoodPhotoInput {
  /** Base64-encoded binary image data (without `data:...;base64,` prefix). */
  base64Data: string;
  /** Validated image MIME type (e.g. `image/jpeg`). */
  mimeType: string;
  /** Optional user-supplied context (e.g. cooking oils or hidden ingredients). */
  notes?: string;
}

/**
 * Parses and defensively validates the JSON text returned by Gemini against
 * the {@link AiFoodAnalysisResponse} contract.
 */
function parseAndValidateAiResponse(rawText: string): AiFoodAnalysisResponse {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error("Gemini returned malformed JSON.");
  }

  if (!parsed || typeof parsed !== "object" || !Array.isArray((parsed as { items?: unknown }).items)) {
    throw new Error("Gemini response did not include an items array.");
  }

  const rawItems = (parsed as { items: unknown[] }).items;
  const items: AiFoodAnalysisItem[] = [];

  for (const entry of rawItems) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const name = typeof obj.name === "string" ? obj.name.trim() : "";
    if (!name) continue;

    const gramsRaw = Number(obj.estimated_grams);
    const estimated_grams =
      Number.isFinite(gramsRaw) && gramsRaw > 0
        ? Math.max(1, Math.round(gramsRaw))
        : 100;

    items.push({
      name,
      estimated_grams,
      calories: roundCalories(Number(obj.calories)),
      protein_g: roundMacro(Number(obj.protein_g)),
      carbs_g: roundMacro(Number(obj.carbs_g)),
      fat_g: roundMacro(Number(obj.fat_g)),
      confidence_note:
        typeof obj.confidence_note === "string" && obj.confidence_note.trim().length > 0
          ? obj.confidence_note.trim()
          : "Visual estimate based on standard cooked portions.",
    });
  }

  // Filter out accidentally negative or completely NaN entries handled by helpers.
  const sanitized = items.filter((item) => toNonNegativeFinite(item.estimated_grams) > 0);
  return { items: sanitized };
}

/**
 * Detects HTTP 404 / model-deprecation errors returned by the Gemini API so
 * callers can transparently try the next fallback model.
 */
function isModelUnavailableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { status?: unknown; message?: unknown };
  if (candidate.status === 404) return true;
  if (typeof candidate.message === "string") {
    const msg = candidate.message.toLowerCase();
    return (
      msg.includes("not_found") ||
      msg.includes("no longer available") ||
      msg.includes("is not found")
    );
  }
  return false;
}

/**
 * Sends a food photo to Gemini and returns structured item estimates.
 *
 * Model selection order:
 * 1. Explicit `process.env.GEMINI_MODEL` override (no fallback).
 * 2. Cached working model discovered after a previous 404 fallback.
 * 3. `gemini-2.5-flash` -> `gemini-3.5-flash-lite` -> `gemini-3-flash-preview`.
 *
 * Note: `maxOutputTokens` is intentionally left unset so thinking tokens never
 * truncate the structured JSON output.
 */
export async function analyzeFoodPhoto(
  input: AnalyzeFoodPhotoInput
): Promise<AiFoodAnalysisResponse> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiConfigError();
  }

  const envModel = process.env.GEMINI_MODEL?.trim();
  const candidates: readonly string[] = envModel
    ? [envModel]
    : cachedWorkingModel
      ? [cachedWorkingModel]
      : [PRIMARY_GEMINI_MODEL, ...FALLBACK_GEMINI_MODELS];

  const ai = new GoogleGenAI({ apiKey });
  const trimmedNotes = input.notes?.trim().slice(0, 300);
  const userPrompt = trimmedNotes
    ? `Identify every visible food item, estimate its weight in grams and macros, and account for likely cooking oils or sauces. Extra user context: "${trimmedNotes}".`
    : "Identify every visible food item, estimate its weight in grams and macros, and account for likely cooking oils or sauces.";

  let lastError: unknown;

  for (let i = 0; i < candidates.length; i += 1) {
    const model = candidates[i];
    const hasNext = i < candidates.length - 1;

    try {
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: "user",
            parts: [
              {
                inlineData: {
                  mimeType: input.mimeType,
                  data: input.base64Data,
                },
              },
              { text: userPrompt },
            ],
          },
        ],
        config: {
          systemInstruction: SPORTS_NUTRITIONIST_SYSTEM_PROMPT,
          responseMimeType: "application/json",
          responseSchema: FOOD_ANALYSIS_RESPONSE_SCHEMA,
          temperature: 0.2,
        },
      });

      const text = response.text?.trim();
      if (!text) {
        throw new Error("Gemini returned an empty response.");
      }

      if (!envModel) {
        cachedWorkingModel = model;
      }

      return parseAndValidateAiResponse(text);
    } catch (error) {
      lastError = error;
      if (isModelUnavailableError(error) && hasNext) {
        console.warn(
          `[gemini] Model "${model}" unavailable (404); falling back to "${candidates[i + 1]}".`
        );
        continue;
      }
      throw error;
    }
  }

  throw lastError ?? new Error("No Gemini model succeeded.");
}
