"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Camera,
  CameraOff,
  Loader2,
  Package,
  Plus,
  ScanBarcode,
  Search,
  X,
} from "lucide-react";

import {
  createIngredientFromBarcode,
  scaleMacrosForGrams,
} from "@/lib/nutrition";
import type {
  BarcodeProduct,
  MealIngredient,
} from "@/types/nutrition";

/** Props for {@link BarcodeScannerPanel}. */
export interface BarcodeScannerPanelProps {
  /** Callback invoked when the user confirms a scanned product and gram weight. */
  onAddIngredient: (ingredient: MealIngredient) => void;
}

/** Minimal interface matching the `Html5Qrcode` instance we use dynamically. */
interface DynamicHtml5Qrcode {
  start: (
    cameraConfig: { facingMode: string },
    config: {
      fps: number;
      qrbox: { width: number; height: number };
      formatsToSupport?: number[];
      aspectRatio?: number;
    },
    onSuccess: (decodedText: string) => void,
    onError: () => void
  ) => Promise<void>;
  stop: () => Promise<void>;
  clear: () => void;
  isScanning?: boolean;
}

/** Verified public Open Food Facts barcodes for quick desktop/demo testing. */
const QUICK_SAMPLE_BARCODES = [
  { code: "0030000010402", label: "Quaker Oats" },
  { code: "7394376616228", label: "Oatly Barista" },
  { code: "3017620422003", label: "Nutella" },
] as const;

/** Quick portion presets (grams) shown beneath the weight input. */
const GRAM_PRESETS = [30, 50, 100, 150, 200] as const;

/** Formats macro numbers without unnecessary trailing `.0`. */
function fmt(val: number): string {
  return Number.isInteger(val) ? String(val) : val.toFixed(1);
}

/**
 * Method A — Packaged Barcode Scanner & Manual Lookup panel.
 *
 * Uses `html5-qrcode` via **dynamic `import()`** inside client event handlers
 * so Next.js SSR never evaluates browser-only camera APIs. Always exposes a
 * numeric manual fallback input for desktop testing or damaged labels.
 */
export function BarcodeScannerPanel({
  onAddIngredient,
}: BarcodeScannerPanelProps) {
  const scannerRef = useRef<DynamicHtml5Qrcode | null>(null);
  const scanLockRef = useRef(false);

  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isStartingCamera, setIsStartingCamera] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [manualCode, setManualCode] = useState("");
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [product, setProduct] = useState<BarcodeProduct | null>(null);
  const [gramsInput, setGramsInput] = useState("100");
  const [imageLoadFailed, setImageLoadFailed] = useState(false);

  /** Gracefully stops and cleans up any active camera stream. */
  const stopCamera = useCallback(async () => {
    const instance = scannerRef.current;
    scannerRef.current = null;
    setIsCameraActive(false);
    setIsStartingCamera(false);
    scanLockRef.current = false;

    if (!instance) return;
    try {
      if (instance.isScanning) {
        await instance.stop();
      }
    } catch {
      // Ignore stop errors if the browser already revoked the camera track.
    }
    try {
      instance.clear();
    } catch {
      // Ignore DOM cleanup errors during unmount races.
    }
  }, []);

  // Always release the camera stream when switching tabs or unmounting.
  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, [stopCamera]);

  /** Fetches product nutrition from our server route `GET /api/barcode/[code]`. */
  const lookupBarcode = useCallback(async (rawCode: string) => {
    const cleaned = rawCode.replace(/[\s-]+/g, "").trim();
    if (!cleaned) {
      setLookupError("Please enter a barcode number first.");
      return;
    }

    setLookupError(null);
    setIsLookingUp(true);
    setImageLoadFailed(false);

    try {
      const response = await fetch(
        `/api/barcode/${encodeURIComponent(cleaned)}`,
        { method: "GET" }
      );
      const rawText = await response.text();
      let payload: { product?: BarcodeProduct; error?: string; details?: string } | null = null;
      try {
        payload = rawText ? (JSON.parse(rawText) as { product?: BarcodeProduct; error?: string; details?: string }) : null;
      } catch {
        payload = null;
      }

      if (!response.ok || !payload?.product) {
        setProduct(null);
        const errorTitle = payload?.error ?? `Lookup failed (HTTP ${response.status}).`;
        const errorDetail = payload?.details;
        setLookupError(errorDetail ? `${errorTitle} ${errorDetail}` : errorTitle);
        return;
      }

      setProduct(payload.product);
      setManualCode(payload.product.code);
      setGramsInput("100");
    } catch {
      setProduct(null);
      setLookupError(
        "Network error while looking up that barcode. Please try again."
      );
    } finally {
      setIsLookingUp(false);
    }
  }, []);

  /** Dynamically imports `html5-qrcode` and opens the rear camera stream. */
  const startCamera = async () => {
    setCameraError(null);
    setLookupError(null);
    setIsStartingCamera(true);
    scanLockRef.current = false;

    try {
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import(
        "html5-qrcode"
      );

      // Tear down any lingering instance before mounting a fresh stream.
      await stopCamera();
      setIsStartingCamera(true);

      const scanner = new Html5Qrcode("barcode-reader", {
        verbose: false,
      }) as unknown as DynamicHtml5Qrcode;
      scannerRef.current = scanner;

      const supportedFormats = [
        Html5QrcodeSupportedFormats.EAN_13,
        Html5QrcodeSupportedFormats.EAN_8,
        Html5QrcodeSupportedFormats.UPC_A,
        Html5QrcodeSupportedFormats.UPC_E,
        Html5QrcodeSupportedFormats.CODE_128,
      ];

      await scanner.start(
        { facingMode: "environment" },
        {
          fps: 10,
          qrbox: { width: 250, height: 150 },
          formatsToSupport: supportedFormats,
          aspectRatio: 1.5,
        },
        (decodedText) => {
          // Guard against multiple rapid decode callbacks for the same frame.
          if (scanLockRef.current) return;
          scanLockRef.current = true;
          const sanitized = decodedText.replace(/[\s-]+/g, "").trim();
          setManualCode(sanitized);
          void stopCamera();
          void lookupBarcode(sanitized);
        },
        () => {
          // Per-frame decode misses are expected while aiming the camera.
        }
      );

      setIsCameraActive(true);
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      const isPermissionIssue =
        message.toLowerCase().includes("permission") ||
        message.toLowerCase().includes("notallowed");
      setCameraError(
        isPermissionIssue
          ? "Camera permission was denied. Allow camera access in browser settings or enter the barcode manually below."
          : "Camera scanner isn't available on this device or browser (mobile scanners require HTTPS or localhost). Use manual barcode lookup below."
      );
      await stopCamera();
    } finally {
      setIsStartingCamera(false);
    }
  };

  const handleManualSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void lookupBarcode(manualCode);
  };

  const parsedGrams = Number(gramsInput);
  const safeGrams =
    Number.isFinite(parsedGrams) && parsedGrams > 0 ? parsedGrams : 0;
  const previewMacros = product
    ? scaleMacrosForGrams(product.per100g, safeGrams)
    : null;

  const handleConfirmAdd = () => {
    if (!product || safeGrams <= 0) return;
    onAddIngredient(createIngredientFromBarcode(product, safeGrams));
    setProduct(null);
    setGramsInput("100");
    setManualCode("");
    setImageLoadFailed(false);
  };

  return (
    <div className="space-y-4">
      {/* Camera Scanner Container */}
      <div className="overflow-hidden rounded-2xl border border-border bg-ink/[0.03]">
        <div
          className={`relative w-full overflow-hidden bg-[#141B17] ${
            isCameraActive ? "min-h-[230px]" : "hidden"
          }`}
        >
          <div id="barcode-reader" className="w-full" />
          <button
            id="barcode-stop-camera-btn"
            type="button"
            onClick={() => void stopCamera()}
            className="absolute right-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-full bg-ink/80 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur transition hover:bg-ink"
          >
            <CameraOff className="h-3.5 w-3.5" />
            Stop
          </button>
          <p className="pointer-events-none absolute inset-x-0 bottom-3 text-center text-xs font-medium text-white/90 drop-shadow">
            Align EAN-13 or UPC barcode inside the frame
          </p>
        </div>

        {!isCameraActive && (
          <div className="flex flex-col items-center justify-center px-5 py-6 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-soft text-emerald">
              <ScanBarcode className="h-5 w-5" />
            </div>
            <p className="mt-3 text-sm font-bold text-ink">
              Scan packaged product barcode
            </p>
            <p className="mt-1 max-w-xs text-xs text-ink-secondary">
              Supports EAN-13, EAN-8, and UPC codes via your mobile camera.
            </p>
            <button
              id="barcode-start-camera-btn"
              type="button"
              disabled={isStartingCamera}
              onClick={() => void startCamera()}
              className="mt-4 inline-flex h-10 items-center gap-2 rounded-xl bg-ink px-4 text-sm font-semibold text-white transition hover:bg-ink/90 active:scale-[0.98] disabled:opacity-60"
            >
              {isStartingCamera ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Starting camera…
                </>
              ) : (
                <>
                  <Camera className="h-4 w-4" />
                  Open Camera Scanner
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {cameraError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl bg-warning-soft px-3.5 py-2.5 text-xs leading-relaxed text-warning"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{cameraError}</span>
        </div>
      )}

      {/* Manual Barcode Fallback */}
      <form onSubmit={handleManualSubmit} className="space-y-2.5">
        <label
          htmlFor="manual-barcode-input"
          className="block text-xs font-semibold text-ink-secondary"
        >
          Or enter barcode number manually
        </label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input
              id="manual-barcode-input"
              type="text"
              inputMode="numeric"
              placeholder="e.g. 0030000010402"
              value={manualCode}
              onChange={(event) => setManualCode(event.target.value)}
              className="h-11 w-full rounded-xl border border-border bg-surface-subtle pl-10 pr-3 font-mono text-sm text-ink outline-none transition focus:border-emerald focus:bg-surface focus:ring-2 focus:ring-emerald/15"
            />
          </div>
          <button
            id="barcode-lookup-btn"
            type="submit"
            disabled={isLookingUp || manualCode.trim().length === 0}
            className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-emerald px-4 text-sm font-semibold text-white transition hover:bg-emerald-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isLookingUp ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              "Lookup"
            )}
          </button>
        </div>

        {/* Sample Barcodes for Instant Testing */}
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="text-[11px] font-medium text-ink-muted">
            Quick test:
          </span>
          {QUICK_SAMPLE_BARCODES.map((sample) => (
            <button
              key={sample.code}
              id={`sample-barcode-${sample.code}`}
              type="button"
              onClick={() => {
                setManualCode(sample.code);
                void lookupBarcode(sample.code);
              }}
              className="rounded-full bg-surface-muted px-2.5 py-1 text-[11px] font-semibold text-ink-secondary transition hover:bg-emerald-soft hover:text-emerald"
            >
              {sample.label}
            </button>
          ))}
        </div>
      </form>

      {/* Lookup Error Feedback */}
      {lookupError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl bg-danger-soft px-3.5 py-3 text-xs leading-relaxed text-danger"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{lookupError}</span>
        </div>
      )}

      {/* Found Product Preview & Consumed Weight Prompt */}
      {product && previewMacros && (
        <div
          id="barcode-product-preview"
          className="animate-enter space-y-4 rounded-2xl border border-emerald/25 bg-emerald-soft/45 p-4"
        >
          <div className="flex items-start gap-3">
            {product.imageUrl && !imageLoadFailed ? (
              <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-border bg-white">
                <Image
                  src={product.imageUrl}
                  alt={product.productName}
                  fill
                  unoptimized
                  sizes="56px"
                  className="object-contain p-1"
                  onError={() => setImageLoadFailed(true)}
                />
              </div>
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-border bg-white text-ink-muted">
                <Package className="h-5 w-5" />
              </div>
            )}

            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-bold text-ink">
                    {product.productName}
                  </h3>
                  <p className="text-xs text-ink-secondary">
                    {product.brand ? `${product.brand} · ` : ""}
                    <span className="font-mono">{product.code}</span>
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Dismiss product preview"
                  onClick={() => setProduct(null)}
                  className="rounded-full p-1 text-ink-muted hover:bg-surface hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-1 text-[11px] font-medium text-ink-muted tabular-nums">
                Per 100g: {product.per100g.calories} kcal ·{" "}
                {fmt(product.per100g.protein_g)}P ·{" "}
                {fmt(product.per100g.carbs_g)}C · {fmt(product.per100g.fat_g)}F
              </p>
            </div>
          </div>

          {!product.hasNutritionData && (
            <div className="flex items-start gap-2 rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                Open Food Facts has incomplete macro data for this barcode.
                Values defaulted to 0 where missing.
              </span>
            </div>
          )}

          {/* Consumed Weight Prompt */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="barcode-grams-input"
                className="text-xs font-bold text-ink"
              >
                Consumed weight (grams)
              </label>
              <div className="flex items-center rounded-xl border border-border bg-surface px-2.5 focus-within:border-emerald focus-within:ring-2 focus-within:ring-emerald/15">
                <input
                  id="barcode-grams-input"
                  type="number"
                  inputMode="decimal"
                  min={1}
                  max={10000}
                  step="1"
                  value={gramsInput}
                  onChange={(event) => setGramsInput(event.target.value)}
                  className="h-10 w-20 bg-transparent text-right font-mono text-base font-bold text-ink tabular-nums outline-none"
                />
                <span className="ml-1 font-mono text-xs font-semibold text-ink-muted">
                  g
                </span>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {GRAM_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setGramsInput(String(preset))}
                  className={`rounded-lg px-2.5 py-1 font-mono text-xs font-semibold transition ${
                    Number(gramsInput) === preset
                      ? "bg-emerald text-white"
                      : "bg-surface text-ink-secondary hover:text-ink"
                  }`}
                >
                  {preset}g
                </button>
              ))}
            </div>
          </div>

          {/* Live Computed Macros */}
          <div className="grid grid-cols-4 gap-2 rounded-xl bg-surface p-2.5 text-center tabular-nums">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                Calories
              </p>
              <p
                id="barcode-preview-kcal"
                className="text-sm font-extrabold text-ink"
              >
                {previewMacros.calories}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-protein">
                Protein
              </p>
              <p
                id="barcode-preview-protein"
                className="text-sm font-bold text-ink"
              >
                {fmt(previewMacros.protein_g)}g
              </p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-carbs">
                Carbs
              </p>
              <p
                id="barcode-preview-carbs"
                className="text-sm font-bold text-ink"
              >
                {fmt(previewMacros.carbs_g)}g
              </p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-fat">
                Fat
              </p>
              <p
                id="barcode-preview-fat"
                className="text-sm font-bold text-ink"
              >
                {fmt(previewMacros.fat_g)}g
              </p>
            </div>
          </div>

          <button
            id="barcode-add-to-meal-btn"
            type="button"
            disabled={safeGrams <= 0}
            onClick={handleConfirmAdd}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald px-4 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-hover active:scale-[0.99] disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            Add {safeGrams > 0 ? `${fmt(safeGrams)}g ` : ""}to Current Meal
          </button>
        </div>
      )}
    </div>
  );
}
