export type CompressedImageResult = {
  blob: Blob;
  fileName: string;
  mimeType: string;
  compressed: boolean;
};

/**
 * Compresses large images via an offscreen canvas while keeping reasonable
 * visual quality (max 1920px on longest edge, 0.85 JPEG/WebP quality).
 * Falls back to the original file if compression fails or yields a larger blob.
 */
export async function compressImageIfNeeded(
  file: File,
  preserveOriginal: boolean
): Promise<CompressedImageResult> {
  if (
    preserveOriginal ||
    !file.type.startsWith("image/") ||
    file.type === "image/gif" ||
    file.type === "image/svg+xml" ||
    file.size < 250 * 1024
  ) {
    return {
      blob: file,
      fileName: file.name,
      mimeType: file.type || "image/jpeg",
      compressed: false,
    };
  }

  try {
    const objectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = objectUrl;
    });
    URL.revokeObjectURL(objectUrl);

    const maxEdge = 1920;
    const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return {
        blob: file,
        fileName: file.name,
        mimeType: file.type || "image/jpeg",
        compressed: false,
      };
    }

    ctx.drawImage(img, 0, 0, targetW, targetH);
    const outputMime =
      file.type === "image/png" ? "image/png" : "image/jpeg";
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, outputMime, 0.85)
    );

    if (!blob || blob.size >= file.size) {
      return {
        blob: file,
        fileName: file.name,
        mimeType: file.type || "image/jpeg",
        compressed: false,
      };
    }

    return {
      blob,
      fileName: file.name,
      mimeType: outputMime,
      compressed: true,
    };
  } catch {
    return {
      blob: file,
      fileName: file.name,
      mimeType: file.type || "image/jpeg",
      compressed: false,
    };
  }
}

export function formatAttachmentSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const URL_REGEX = /\bhttps?:\/\/[^\s<>"']+/gi;

export function extractUrlsFromText(text: string): string[] {
  if (!text) return [];
  const matches = text.match(URL_REGEX);
  return matches ? Array.from(new Set(matches)) : [];
}
