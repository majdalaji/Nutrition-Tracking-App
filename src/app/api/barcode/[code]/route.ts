/**
 * API Route: `GET /api/barcode/[code]`
 *
 * Proxies barcode lookups to the public Open Food Facts API v2, validates
 * numeric EAN/UPC formats, normalizes product metadata and per-100g macros,
 * and returns clean HTTP status codes (`200`, `400`, `404`, `502`).
 */

import { NextRequest, NextResponse } from "next/server";

import {
  fetchProductByBarcode,
  isValidBarcode,
  sanitizeBarcode,
} from "@/lib/openFoodFacts";
import type { ApiErrorResponse, BarcodeProduct } from "@/types/nutrition";

/** Successful response body returned by `GET /api/barcode/[code]`. */
interface BarcodeSuccessResponse {
  product: BarcodeProduct;
}

/**
 * Handles packaged barcode lookups.
 * Uses Next.js 16 async `params` resolution.
 */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ code: string }> }
): Promise<NextResponse<BarcodeSuccessResponse | ApiErrorResponse>> {
  const { code: rawCode } = await context.params;
  const code = sanitizeBarcode(rawCode);

  if (!isValidBarcode(code)) {
    return NextResponse.json(
      {
        error: "Invalid barcode format.",
        details: "Please enter 8 to 14 digits (EAN-8, UPC-A, EAN-13, or GTIN-14).",
      },
      { status: 400 }
    );
  }

  try {
    const product = await fetchProductByBarcode(code);

    if (!product) {
      return NextResponse.json(
        {
          error: "Product not found in Open Food Facts.",
          details: `No entry matched barcode ${code}. Try verifying the digits or use AI Food Photo instead.`,
        },
        { status: 404 }
      );
    }

    return NextResponse.json({ product }, { status: 200 });
  } catch (error) {
    console.error("[api/barcode] Upstream lookup failed:", error);
    return NextResponse.json(
      {
        error: "Unable to reach the Open Food Facts database right now.",
        details: "Please try again in a moment or estimate the meal using AI Food Photo.",
      },
      { status: 502 }
    );
  }
}
