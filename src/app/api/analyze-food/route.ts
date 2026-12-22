/**
 * API Route: `POST /api/analyze-food`
 *
 * Requires an active authenticated Supabase session (returns HTTP `401` when
 * unauthenticated) to protect the server-side `GEMINI_API_KEY`.
 *
 * Accepts either:
 * 1. `multipart/form-data` with an `image` file field (and optional `notes`), or
 * 2. `application/json` with `{ imageBase64, mimeType, notes }`.
 *
 * Validates MIME type and payload size on the server, invokes Gemini 2.5 Flash
 * with Structured Outputs via `@google/genai`, and returns strict JSON matching:
 * `{ "items": [{ "name", "unit", "quantity", "estimated_grams_per_piece", "estimated_grams", "calories", "protein_g", "carbs_g", "fat_g", "confidence_note" }] }`.
 */

import { NextRequest, NextResponse } from "next/server";

import {
  ALLOWED_IMAGE_MIME_TYPES,
  GeminiConfigError,
  MAX_IMAGE_BYTES,
  analyzeFoodPhoto,
} from "@/lib/gemini";
import { SupabaseConfigError } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { AiFoodAnalysisResponse, ApiErrorResponse } from "@/types/nutrition";

/** Expected JSON request payload alternative to `multipart/form-data`. */
interface JsonImagePayload {
  imageBase64?: unknown;
  mimeType?: unknown;
  notes?: unknown;
}

/** Normalized image extracted from either multipart or JSON request bodies. */
interface ExtractedImage {
  base64Data: string;
  mimeType: string;
  byteLength: number;
  notes?: string;
}

/** Normalizes a MIME type string (lowercase, strips parameters like `;charset=...`). */
function normalizeMimeType(raw: string): string {
  return raw.split(";")[0]?.trim().toLowerCase() ?? "";
}

/** Strips an optional `data:<mime>;base64,` URI prefix from a base64 string. */
function stripDataUrlPrefix(value: string): string {
  const commaIdx = value.indexOf(",");
  if (value.startsWith("data:") && commaIdx !== -1) {
    return value.slice(commaIdx + 1).trim();
  }
  return value.trim();
}

/**
 * Estimates decoded byte length of a base64 string without allocating a full copy.
 */
function estimateBase64Bytes(base64: string): number {
  const sanitized = base64.replace(/\s+/g, "");
  const padding = sanitized.endsWith("==") ? 2 : sanitized.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((sanitized.length * 3) / 4) - padding);
}

/** Parses an incoming request into normalized base64 image data + optional notes. */
async function extractImageFromRequest(
  request: NextRequest
): Promise<{ data?: ExtractedImage; errorResponse?: NextResponse<ApiErrorResponse> }> {
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";

  if (contentType.includes("multipart/form-data")) {
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return {
        errorResponse: NextResponse.json(
          { error: "Could not parse uploaded form data." },
          { status: 400 }
        ),
      };
    }

    const fileEntry = formData.get("image");
    if (!(fileEntry instanceof File) || fileEntry.size === 0) {
      return {
        errorResponse: NextResponse.json(
          { error: "Please attach a food photo in the `image` field." },
          { status: 400 }
        ),
      };
    }

    const mimeType = normalizeMimeType(fileEntry.type);
    if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
      return {
        errorResponse: NextResponse.json(
          {
            error: "Unsupported image format.",
            details: "Please upload a JPEG, PNG, WebP, or HEIC photo.",
          },
          { status: 415 }
        ),
      };
    }

    if (fileEntry.size > MAX_IMAGE_BYTES) {
      return {
        errorResponse: NextResponse.json(
          {
            error: "Image is too large.",
            details: "Please choose a photo smaller than 6 MB.",
          },
          { status: 413 }
        ),
      };
    }

    const notesEntry = formData.get("notes");
    const notes =
      typeof notesEntry === "string" ? notesEntry.trim().slice(0, 300) : undefined;
    const buffer = Buffer.from(await fileEntry.arrayBuffer());

    return {
      data: {
        base64Data: buffer.toString("base64"),
        mimeType,
        byteLength: buffer.byteLength,
        notes,
      },
    };
  }

  if (contentType.includes("application/json")) {
    let body: JsonImagePayload;
    try {
      body = (await request.json()) as JsonImagePayload;
    } catch {
      return {
        errorResponse: NextResponse.json(
          { error: "Invalid JSON request body." },
          { status: 400 }
        ),
      };
    }

    if (typeof body.imageBase64 !== "string" || typeof body.mimeType !== "string") {
      return {
        errorResponse: NextResponse.json(
          {
            error: "Missing `imageBase64` or `mimeType` field.",
            details: "Send multipart/form-data (`image`) or JSON (`imageBase64`, `mimeType`).",
          },
          { status: 400 }
        ),
      };
    }

    const mimeType = normalizeMimeType(body.mimeType);
    if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
      return {
        errorResponse: NextResponse.json(
          {
            error: "Unsupported image format.",
            details: "Please provide image/jpeg, image/png, image/webp, or image/heic.",
          },
          { status: 415 }
        ),
      };
    }

    const base64Data = stripDataUrlPrefix(body.imageBase64);
    const byteLength = estimateBase64Bytes(base64Data);

    if (byteLength === 0) {
      return {
        errorResponse: NextResponse.json(
          { error: "Provided image payload is empty." },
          { status: 400 }
        ),
      };
    }

    if (byteLength > MAX_IMAGE_BYTES) {
      return {
        errorResponse: NextResponse.json(
          {
            error: "Image is too large.",
            details: "Please provide an image smaller than 6 MB.",
          },
          { status: 413 }
        ),
      };
    }

    const notes =
      typeof body.notes === "string" ? body.notes.trim().slice(0, 300) : undefined;

    return {
      data: { base64Data, mimeType, byteLength, notes },
    };
  }

  return {
    errorResponse: NextResponse.json(
      {
        error: "Unsupported content type.",
        details: "Use multipart/form-data with an `image` file or application/json.",
      },
      { status: 415 }
    ),
  };
}

/**
 * Handles AI meal photo analysis requests via Gemini 2.5 Flash.
 * Rejects unauthenticated requests with HTTP `401` before inspecting uploads
 * or invoking Gemini.
 */
export async function POST(
  request: NextRequest
): Promise<NextResponse<AiFoodAnalysisResponse | ApiErrorResponse>> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        {
          error: "Authentication required.",
          details: "Please sign in to analyze meal photos with Gemini AI.",
        },
        { status: 401 }
      );
    }
  } catch (error) {
    if (error instanceof SupabaseConfigError) {
      return NextResponse.json(
        {
          error: "Supabase is not configured on the server.",
          details:
            "Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local and restart the server.",
        },
        { status: 503 }
      );
    }
    console.error("[api/analyze-food] Session verification failed:", error);
    return NextResponse.json(
      {
        error: "Authentication required.",
        details: "Please sign in again to analyze meal photos with Gemini AI.",
      },
      { status: 401 }
    );
  }

  const { data, errorResponse } = await extractImageFromRequest(request);
  if (errorResponse || !data) {
    return (
      errorResponse ??
      NextResponse.json({ error: "Invalid image upload." }, { status: 400 })
    );
  }

  try {
    const result = await analyzeFoodPhoto({
      base64Data: data.base64Data,
      mimeType: data.mimeType,
      notes: data.notes,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    if (error instanceof GeminiConfigError) {
      return NextResponse.json(
        {
          error: "Gemini API key is not configured.",
          details: "Copy .env.example to .env.local, add your GEMINI_API_KEY, and restart the server.",
        },
        { status: 503 }
      );
    }

    console.error("[api/analyze-food] Gemini analysis failed:", error);
    return NextResponse.json(
      {
        error: "Could not analyze the food photo right now.",
        details: "Please retry with a clearer photo or add ingredients manually by barcode.",
      },
      { status: 502 }
    );
  }
}
