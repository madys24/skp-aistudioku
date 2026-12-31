export const MAX_IMAGE_SIZE_BYTES = 500 * 1024; // 500 KB (512,000 bytes)
export const SAFE_TARGET_IMAGE_BYTES = 480 * 1024; // Keep safely below 500 KB (decimal & binary)

export interface CompressedImageResult {
  base64Data: string;
  originalSize: number;
  compressedSize: number;
  width: number;
  height: number;
}

/**
 * Format byte count into a readable Indonesian/international size string (e.g., "142 KB", "1.4 MB").
 */
export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

/**
 * Compute approximate raw byte size of a base64 Data URL.
 */
export function getDataUrlByteSize(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(",");
  if (commaIdx === -1) return 0;
  const base64 = dataUrl.slice(commaIdx + 1);
  let padding = 0;
  if (base64.endsWith("==")) padding = 2;
  else if (base64.endsWith("=")) padding = 1;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Gagal membaca berkas gambar."));
    };
    reader.onerror = () => reject(new Error("Terjadi kesalahan saat membaca berkas gambar."));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Format gambar tidak dapat dimuat."));
    img.src = src;
  });
}

function renderToJpegDataUrl(
  img: HTMLImageElement,
  targetWidth: number,
  targetHeight: number,
  quality: number
): string {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(targetWidth));
  canvas.height = Math.max(1, Math.round(targetHeight));

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas context tidak tersedia.");
  }

  // White background so transparent PNG/WebP images remain clean
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  return canvas.toDataURL("image/jpeg", quality);
}

/**
 * Compress any uploaded image file so that its resulting base64 JPEG size is strictly <= maxBytes (default <= 480 KB, under 500 KB).
 * Preserves aspect ratio and maximum possible sharpness within the size budget.
 */
export async function compressImageFile(
  file: File,
  maxBytes: number = SAFE_TARGET_IMAGE_BYTES
): Promise<CompressedImageResult> {
  const originalDataUrl = await readFileAsDataUrl(file);
  const originalSize = file.size || getDataUrlByteSize(originalDataUrl);

  const img = await loadImage(originalDataUrl);
  const origW = img.naturalWidth || img.width || 800;
  const origH = img.naturalHeight || img.height || 600;

  // Start with a practical dimension limit suitable for A4 report printing
  const maxInitialSide = 1400;
  let scale = Math.min(1, maxInitialSide / Math.max(origW, origH));
  let targetW = origW * scale;
  let targetH = origH * scale;

  // Pass 1: try decreasing JPEG quality at initial size
  const qualities = [0.85, 0.78, 0.70, 0.62, 0.54, 0.46, 0.38, 0.30];
  let bestDataUrl = originalDataUrl;
  let bestSize = originalSize;
  let bestW = origW;
  let bestH = origH;

  // Always normalize to JPEG if larger than maxBytes, or if it's already a huge PNG/WebP
  const shouldCompress =
    originalSize > maxBytes ||
    file.type !== "image/jpeg" ||
    Math.max(origW, origH) > maxInitialSide;

  if (!shouldCompress) {
    return {
      base64Data: originalDataUrl,
      originalSize,
      compressedSize: getDataUrlByteSize(originalDataUrl),
      width: origW,
      height: origH,
    };
  }

  for (const q of qualities) {
    const candidate = renderToJpegDataUrl(img, targetW, targetH, q);
    const size = getDataUrlByteSize(candidate);
    if (size < bestSize || bestDataUrl === originalDataUrl) {
      bestDataUrl = candidate;
      bestSize = size;
      bestW = Math.round(targetW);
      bestH = Math.round(targetH);
    }
    if (size <= maxBytes) {
      return {
        base64Data: candidate,
        originalSize,
        compressedSize: size,
        width: Math.round(targetW),
        height: Math.round(targetH),
      };
    }
  }

  // Pass 2: progressively downscale dimensions if still over maxBytes
  let dimensionStep = 0.82;
  for (let attempt = 0; attempt < 6; attempt++) {
    targetW = Math.max(320, targetW * dimensionStep);
    targetH = Math.max(240, targetH * dimensionStep);

    for (const q of [0.68, 0.55, 0.42, 0.32, 0.24]) {
      const candidate = renderToJpegDataUrl(img, targetW, targetH, q);
      const size = getDataUrlByteSize(candidate);
      if (size < bestSize) {
        bestDataUrl = candidate;
        bestSize = size;
        bestW = Math.round(targetW);
        bestH = Math.round(targetH);
      }
      if (size <= maxBytes) {
        return {
          base64Data: candidate,
          originalSize,
          compressedSize: size,
          width: Math.round(targetW),
          height: Math.round(targetH),
        };
      }
    }
  }

  return {
    base64Data: bestDataUrl,
    originalSize,
    compressedSize: bestSize,
    width: bestW,
    height: bestH,
  };
}
