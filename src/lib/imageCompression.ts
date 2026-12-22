/**
 * Client-side food photo compression utility.
 *
 * Modern smartphone cameras routinely produce 4–12 MB images. Resizing the
 * longest edge to `1280px` and re-encoding as JPEG (~0.82 quality) preserves
 * ample visual detail for Gemini portion estimation while cutting upload
 * latency and keeping payloads well below the API route's 6 MB limit.
 */

/** Configuration options for {@link compressFoodImage}. */
export interface CompressImageOptions {
  /** Maximum width or height in pixels. Defaults to `1280`. */
  maxDimension?: number;
  /** JPEG encoding quality between `0` and `1`. Defaults to `0.82`. */
  quality?: number;
}

/** Result returned by {@link compressFoodImage}. */
export interface CompressedImageResult {
  /** Compressed binary image payload ready for `FormData` upload. */
  blob: Blob;
  /** Browser object URL for rendering a local preview (caller must revoke). */
  previewUrl: string;
  /** MIME type of `blob` (typically `image/jpeg`, or original type on fallback). */
  mimeType: string;
  /** Suggested filename matching the encoded MIME type. */
  fileName: string;
}

/**
 * Downscales and compresses a user-selected food image in the browser.
 * Falls back transparently to the original `File` if decoding or canvas
 * encoding fails (e.g. unsupported HEIC on certain desktop browsers).
 */
export async function compressFoodImage(
  file: File,
  options: CompressImageOptions = {}
): Promise<CompressedImageResult> {
  const maxDimension = options.maxDimension ?? 1280;
  const quality = options.quality ?? 0.82;
  const originalPreviewUrl = URL.createObjectURL(file);

  try {
    const img = await loadHtmlImage(originalPreviewUrl);
    const { width, height } = fitDimensions(
      img.naturalWidth || img.width,
      img.naturalHeight || img.height,
      maxDimension
    );

    // If the photo is already small enough and in a common web format, keep it.
    const alreadyCompact =
      width === img.naturalWidth &&
      height === img.naturalHeight &&
      file.size <= 1.2 * 1024 * 1024 &&
      (file.type === "image/jpeg" ||
        file.type === "image/png" ||
        file.type === "image/webp");

    if (alreadyCompact) {
      return {
        blob: file,
        previewUrl: originalPreviewUrl,
        mimeType: file.type,
        fileName: file.name || "meal-photo.jpg",
      };
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");

    if (!context) {
      return {
        blob: file,
        previewUrl: originalPreviewUrl,
        mimeType: file.type || "image/jpeg",
        fileName: file.name || "meal-photo.jpg",
      };
    }

    // Paint a neutral white backdrop before drawing transparent PNG/WebP sources.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(img, 0, 0, width, height);

    const encodedBlob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, "image/jpeg", quality);
    });

    if (!encodedBlob) {
      return {
        blob: file,
        previewUrl: originalPreviewUrl,
        mimeType: file.type || "image/jpeg",
        fileName: file.name || "meal-photo.jpg",
      };
    }

    URL.revokeObjectURL(originalPreviewUrl);
    const baseName = (file.name || "meal-photo").replace(/\.[^/.]+$/, "");
    return {
      blob: encodedBlob,
      previewUrl: URL.createObjectURL(encodedBlob),
      mimeType: "image/jpeg",
      fileName: `${baseName}.jpg`,
    };
  } catch {
    return {
      blob: file,
      previewUrl: originalPreviewUrl,
      mimeType: file.type || "image/jpeg",
      fileName: file.name || "meal-photo.jpg",
    };
  }
}

/** Loads an image element from an object URL and resolves once decoded. */
function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Failed to decode image."));
    img.src = src;
  });
}

/** Calculates aspect-ratio-preserving dimensions bounded by `maxDimension`. */
function fitDimensions(
  sourceWidth: number,
  sourceHeight: number,
  maxDimension: number
): { width: number; height: number } {
  if (sourceWidth <= 0 || sourceHeight <= 0) {
    return { width: maxDimension, height: maxDimension };
  }
  const longest = Math.max(sourceWidth, sourceHeight);
  if (longest <= maxDimension) {
    return { width: sourceWidth, height: sourceHeight };
  }
  const scale = maxDimension / longest;
  return {
    width: Math.max(1, Math.round(sourceWidth * scale)),
    height: Math.max(1, Math.round(sourceHeight * scale)),
  };
}
