"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type DragEvent } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Loader2,
  Sparkles,
  Upload,
  X,
} from "lucide-react";

import { compressFoodImage } from "@/lib/imageCompression";
import { createIngredientFromAiItem } from "@/lib/nutrition";
import type {
  AiFoodAnalysisResponse,
  MealIngredient,
} from "@/types/nutrition";

/** Props for {@link PhotoEstimatorPanel}. */
export interface PhotoEstimatorPanelProps {
  /** Callback invoked with normalized AI-estimated ingredients to stage. */
  onAddIngredients: (ingredients: MealIngredient[]) => void;
}

/** Staged compressed photo ready to submit to `/api/analyze-food`. */
interface SelectedPhoto {
  blob: Blob;
  previewUrl: string;
  fileName: string;
  sizeKb: number;
}

/**
 * Method B — AI Food Photo Estimator panel.
 *
 * Captures or uploads photos of unlabelled/fresh foods, compresses them
 * client-side to speed up mobile uploads, submits to `POST /api/analyze-food`
 * (Gemini 2.5 Flash Structured Outputs), and normalizes detected items into
 * {@link MealIngredient} objects for the unified staging list.
 */
export function PhotoEstimatorPanel({
  onAddIngredients,
}: PhotoEstimatorPanelProps) {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const [photo, setPhoto] = useState<SelectedPhoto | null>(null);
  const [notes, setNotes] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultMessage, setResultMessage] = useState<string | null>(null);

  // Revoke object URLs whenever the selected photo changes or unmounts.
  useEffect(() => {
    return () => {
      if (photo?.previewUrl) {
        URL.revokeObjectURL(photo.previewUrl);
      }
    };
  }, [photo]);

  /** Compresses and previews a selected or dropped image file. */
  const handleFileSelected = async (file: File | null | undefined) => {
    if (!file) return;
    setError(null);
    setResultMessage(null);
    setIsCompressing(true);

    try {
      const compressed = await compressFoodImage(file, {
        maxDimension: 1280,
        quality: 0.82,
      });
      setPhoto((prev) => {
        if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
        return {
          blob: compressed.blob,
          previewUrl: compressed.previewUrl,
          fileName: compressed.fileName,
          sizeKb: Math.max(1, Math.round(compressed.blob.size / 1024)),
        };
      });
    } catch {
      setError("Could not read that image file. Try a JPEG, PNG, or WebP photo.");
    } finally {
      setIsCompressing(false);
    }
  };

  const handleClearPhoto = () => {
    setPhoto((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
    setError(null);
    setResultMessage(null);
    if (cameraInputRef.current) cameraInputRef.current.value = "";
    if (uploadInputRef.current) uploadInputRef.current.value = "";
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void handleFileSelected(file);
    }
  };

  /** Sends the compressed image + optional notes to `/api/analyze-food`. */
  const handleAnalyze = async () => {
    if (!photo) return;
    setError(null);
    setResultMessage(null);
    setIsAnalyzing(true);

    try {
      const formData = new FormData();
      formData.append("image", photo.blob, photo.fileName);
      if (notes.trim()) {
        formData.append("notes", notes.trim());
      }

      const response = await fetch("/api/analyze-food", {
        method: "POST",
        body: formData,
      });

      const rawText = await response.text();
      let payload: { items?: AiFoodAnalysisResponse["items"]; error?: string; details?: string } | null = null;
      try {
        payload = rawText
          ? (JSON.parse(rawText) as { items?: AiFoodAnalysisResponse["items"]; error?: string; details?: string })
          : null;
      } catch {
        payload = null;
      }

      if (response.status === 401) {
        setError(
          "Your session expired. Please sign in again to analyze meal photos with Gemini AI."
        );
        return;
      }

      if (!response.ok || !Array.isArray(payload?.items)) {
        const errorTitle = payload?.error ?? `Analysis failed (HTTP ${response.status}).`;
        const errorDetail = payload?.details;
        setError(errorDetail ? `${errorTitle} ${errorDetail}` : errorTitle);
        return;
      }

      if (payload.items.length === 0) {
        setError(
          "No food items were clearly detected in that photo. Try a brighter overhead shot or add items by barcode."
        );
        return;
      }

      const normalized = payload.items.map(createIngredientFromAiItem);
      onAddIngredients(normalized);
      setResultMessage(
        `Added ${normalized.length} AI-estimated ${
          normalized.length === 1 ? "item" : "items"
        } to Current Meal. Adjust any gram weight or piece count in the staging list.`
      );
      setNotes("");
    } catch {
      setError("Network error while analyzing photo. Please try again.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Hidden File Inputs for Native Camera & Gallery Upload */}
      <input
        ref={cameraInputRef}
        id="photo-camera-input"
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={(event) => void handleFileSelected(event.target.files?.[0])}
      />
      <input
        ref={uploadInputRef}
        id="photo-upload-input"
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        className="sr-only"
        onChange={(event) => void handleFileSelected(event.target.files?.[0])}
      />

      {/* Capture / Dropzone Surface */}
      {!photo ? (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-5 py-7 text-center transition ${
            isDragging
              ? "border-emerald bg-emerald-soft/60"
              : "border-border-strong bg-surface-subtle hover:border-emerald/40"
          }`}
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-carbs-soft text-warning">
            <Sparkles className="h-5 w-5" />
          </div>
          <p className="mt-3 text-sm font-bold text-ink">
            Snap or upload a meal photo
          </p>
          <p className="mt-1 max-w-xs text-xs leading-relaxed text-ink-secondary">
            Gemini AI identifies each component, estimates grams, and accounts
            for likely cooking oils or sauces.
          </p>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              id="photo-take-btn"
              type="button"
              disabled={isCompressing}
              onClick={() => cameraInputRef.current?.click()}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-ink px-4 text-sm font-semibold text-white transition hover:bg-ink/90 active:scale-[0.98]"
            >
              <Camera className="h-4 w-4" />
              Take Photo
            </button>
            <button
              id="photo-upload-btn"
              type="button"
              disabled={isCompressing}
              onClick={() => uploadInputRef.current?.click()}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-surface px-4 text-sm font-semibold text-ink transition hover:border-border-strong hover:bg-surface-muted active:scale-[0.98]"
            >
              <Upload className="h-4 w-4" />
              Upload Image
            </button>
          </div>

          {isCompressing && (
            <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Optimizing photo for upload…
            </p>
          )}
        </div>
      ) : (
        <div className="animate-enter space-y-3">
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-border bg-surface-muted">
            <Image
              src={photo.previewUrl}
              alt="Selected meal photo preview"
              fill
              unoptimized
              sizes="(max-width: 768px) 100vw, 560px"
              className="object-cover"
            />
            <button
              id="photo-remove-btn"
              type="button"
              aria-label="Remove selected photo"
              onClick={handleClearPhoto}
              className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-ink/75 text-white backdrop-blur transition hover:bg-ink"
            >
              <X className="h-4 w-4" />
            </button>
            <span className="absolute bottom-3 left-3 rounded-full bg-ink/70 px-2.5 py-1 font-mono text-[11px] font-medium text-white backdrop-blur">
              {photo.sizeKb} KB ready
            </span>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="photo-context-note"
              className="block text-xs font-semibold text-ink-secondary"
            >
              Optional cooking notes (improves accuracy)
            </label>
            <input
              id="photo-context-note"
              type="text"
              maxLength={300}
              placeholder="e.g. Pan-seared in 1 tbsp olive oil, half portion rice"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              className="h-11 w-full rounded-xl border border-border bg-surface-subtle px-3.5 text-sm text-ink outline-none transition focus:border-emerald focus:bg-surface focus:ring-2 focus:ring-emerald/15"
            />
          </div>

          <button
            id="photo-analyze-btn"
            type="button"
            disabled={isAnalyzing}
            onClick={() => void handleAnalyze()}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald px-5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-hover active:scale-[0.99] disabled:opacity-65"
          >
            {isAnalyzing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Analyzing meal photo…
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Analyze with Gemini AI
              </>
            )}
          </button>
        </div>
      )}

      {/* Status & Error Banners */}
      {resultMessage && (
        <div
          id="photo-success-banner"
          role="status"
          className="animate-enter flex items-start gap-2.5 rounded-xl bg-emerald-soft px-3.5 py-3 text-xs font-medium leading-relaxed text-emerald"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{resultMessage}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl bg-danger-soft px-3.5 py-3 text-xs leading-relaxed text-danger"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
