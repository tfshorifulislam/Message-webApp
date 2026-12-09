import type { FFmpeg } from "@ffmpeg/ffmpeg";

export const MAX_OPTIMIZED_VIDEO_BYTES = 50 * 1024 * 1024;
export const MAX_RAW_CLIENT_VIDEO_BYTES = 1024 * 1024 * 1024;
/**
 * Message videos are E2EE-encrypted and uploaded to Cloudinary as `raw`
 * assets (Free plan cap: 10 MB). Plaintext is compressed to stay below
 * that cap with margin for the encryption tag/container overhead. Keep
 * in sync with MAX_DIRECT_ATTACHMENT_BYTES on the server.
 */
export const MAX_MESSAGE_VIDEO_BYTES = 9_900_000;

function formatMegabytes(bytes: number): number {
  return Math.max(1, Math.round(bytes / (1024 * 1024)));
}

export function computeMinAcceptableVideoKbps(
  width: number,
  height: number
): number {
  const pixels = Math.max(1, width * height);
  if (pixels >= 8_000_000) return 1800; // 4K
  if (pixels >= 3_500_000) return 1100; // 1440p
  if (pixels >= 2_000_000) return 700; // 1080p
  if (pixels >= 900_000) return 400; // 720p
  if (pixels >= 400_000) return 220; // 480p
  return 140; // <= 360p
}

export function planAdaptiveVideoBitrate(input: {
  durationSeconds: number;
  width: number;
  height: number;
  maxOutputBytes?: number;
  safetyFactor?: number;
}): {
  videoKbps: number;
  audioKbps: number;
  minAcceptableKbps: number;
} {
  const duration = Math.max(1, input.durationSeconds);
  const maxBytes = input.maxOutputBytes ?? MAX_OPTIMIZED_VIDEO_BYTES;
  const safety = input.safetyFactor ?? 0.92;

  const totalBudgetKbps = Math.floor(
    ((maxBytes * 8) / 1000 / duration) * safety
  );
  const audioKbps = totalBudgetKbps >= 600 ? 128 : 96;
  const rawVideoKbps = totalBudgetKbps - audioKbps;
  const minAcceptableKbps = computeMinAcceptableVideoKbps(
    input.width,
    input.height
  );

  if (rawVideoKbps < minAcceptableKbps) {
    throw new Error(
      `Video cannot fit within ${formatMegabytes(maxBytes)} MB at its original ${input.width}×${input.height} resolution without unacceptable quality loss. Try a shorter clip.`
    );
  }

  return {
    videoKbps: Math.min(8000, rawVideoKbps),
    audioKbps,
    minAcceptableKbps,
  };
}

type FFmpegConstructor = new () => FFmpeg;

declare global {
  interface Window {
    FFmpegWASM?: {
      FFmpeg?: FFmpegConstructor;
    };
  }
}

const FFMPEG_SCRIPT_URL = "/ffmpeg/ffmpeg.js";
const FFMPEG_CORE_BASE_URL = "https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd";

let ffmpegScriptPromise: Promise<FFmpegConstructor> | null = null;
let ffmpegInstance: FFmpeg | null = null;
let ffmpegLoadPromise: Promise<FFmpeg> | null = null;

function createAbortError(message = "Video optimization cancelled"): DOMException {
  return new DOMException(message, "AbortError");
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw createAbortError();
  }
}

async function loadFfmpegConstructor(): Promise<FFmpegConstructor> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    throw new Error("Video optimization is only supported in the browser.");
  }

  const existing = window.FFmpegWASM?.FFmpeg;
  if (existing) return existing;
  if (ffmpegScriptPromise) return ffmpegScriptPromise;

  ffmpegScriptPromise = new Promise<FFmpegConstructor>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = FFMPEG_SCRIPT_URL;
    script.async = true;
    script.onload = () => {
      const ctor = window.FFmpegWASM?.FFmpeg;
      if (!ctor) {
        ffmpegScriptPromise = null;
        reject(new Error("Failed to initialize FFmpeg browser runtime."));
        return;
      }
      resolve(ctor);
    };
    script.onerror = () => {
      ffmpegScriptPromise = null;
      script.remove();
      reject(new Error("Failed to load FFmpeg worker script."));
    };
    document.head.appendChild(script);
  });

  return ffmpegScriptPromise;
}

async function getLoadedFfmpeg(signal?: AbortSignal): Promise<FFmpeg> {
  throwIfAborted(signal);
  if (ffmpegInstance?.loaded) return ffmpegInstance;
  if (ffmpegLoadPromise) return ffmpegLoadPromise;

  ffmpegLoadPromise = (async () => {
    const [FFmpegCtor, { toBlobURL }] = await Promise.all([
      loadFfmpegConstructor(),
      import("@ffmpeg/util"),
    ]);
    throwIfAborted(signal);

    const ffmpeg = new FFmpegCtor();
    const [coreURL, wasmURL] = await Promise.all([
      toBlobURL(`${FFMPEG_CORE_BASE_URL}/ffmpeg-core.js`, "text/javascript"),
      toBlobURL(`${FFMPEG_CORE_BASE_URL}/ffmpeg-core.wasm`, "application/wasm"),
    ]);
    throwIfAborted(signal);

    await ffmpeg.load({ coreURL, wasmURL }, { signal });
    throwIfAborted(signal);

    ffmpegInstance = ffmpeg;
    return ffmpeg;
  })();

  try {
    return await ffmpegLoadPromise;
  } catch (err) {
    ffmpegLoadPromise = null;
    ffmpegInstance = null;
    throw err;
  }
}

export async function probeVideoMetadata(file: File): Promise<{
  durationSeconds: number;
  width: number;
  height: number;
}> {
  if (typeof document === "undefined") {
    throw new Error("Video metadata is only available in the browser.");
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    return await new Promise((resolve, reject) => {
      const probe = document.createElement("video");
      probe.preload = "metadata";
      probe.onloadedmetadata = () => {
        const duration = probe.duration;
        const width = probe.videoWidth;
        const height = probe.videoHeight;
        if (!Number.isFinite(duration) || duration <= 0 || width <= 0 || height <= 0) {
          reject(new Error("Unable to read video metadata. Please choose another file."));
          return;
        }
        resolve({
          durationSeconds: Number(duration.toFixed(2)),
          width,
          height,
        });
      };
      probe.onerror = () => reject(new Error("Unable to load video file."));
      probe.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function optimizeVideoStatusForUpload(input: {
  file: File;
  durationSeconds: number;
  width: number;
  height: number;
  maxOutputBytes?: number;
  signal?: AbortSignal;
  onProgress?: (percent: number, stage: string) => void;
}): Promise<File> {
  throwIfAborted(input.signal);

  const maxOutputBytes = input.maxOutputBytes ?? MAX_OPTIMIZED_VIDEO_BYTES;

  if (input.file.size <= maxOutputBytes) {
    return input.file;
  }

  if (input.file.size > MAX_RAW_CLIENT_VIDEO_BYTES) {
    throw new Error(
      "Video file exceeds the 1 GB browser processing limit. Please choose a smaller file."
    );
  }

  const firstPlan = planAdaptiveVideoBitrate({
    durationSeconds: input.durationSeconds,
    width: input.width,
    height: input.height,
    maxOutputBytes,
    safetyFactor: 0.92,
  });

  input.onProgress?.(2, "Loading video optimizer...");
  const ffmpeg = await getLoadedFfmpeg(input.signal);
  const { fetchFile } = await import("@ffmpeg/util");
  throwIfAborted(input.signal);

  const extMatch = /\.([a-zA-Z0-9]+)$/.exec(input.file.name);
  const inputExt = extMatch ? extMatch[1].toLowerCase() : "mp4";
  const jobId = crypto.randomUUID().slice(0, 8);
  const inputName = `in-${jobId}.${inputExt}`;
  const outputName = `out-${jobId}.mp4`;

  const onFfmpegProgress = ({ progress }: { progress: number }) => {
    const pct = Math.min(98, Math.max(5, Math.round(progress * 100)));
    input.onProgress?.(pct, `Optimizing video to <= ${formatMegabytes(maxOutputBytes)} MB...`);
  };

  const onAbort = () => {
    try {
      ffmpeg.terminate();
    } catch {
      // ignore terminate errors
    }
    if (ffmpegInstance === ffmpeg) {
      ffmpegInstance = null;
      ffmpegLoadPromise = null;
    }
  };

  input.signal?.addEventListener("abort", onAbort, { once: true });
  ffmpeg.on("progress", onFfmpegProgress);
  try {
    await ffmpeg.writeFile(inputName, await fetchFile(input.file), {
      signal: input.signal,
    });

    const runPass = async (videoKbps: number, audioKbps: number) => {
      throwIfAborted(input.signal);
      await ffmpeg.exec(
        [
          "-i",
          inputName,
          "-c:v",
          "libx264",
          "-preset",
          "veryfast",
          "-b:v",
          `${videoKbps}k`,
          "-maxrate",
          `${Math.round(videoKbps * 1.25)}k`,
          "-bufsize",
          `${Math.round(videoKbps * 2)}k`,
          "-pix_fmt",
          "yuv420p",
          "-c:a",
          "aac",
          "-b:a",
          `${audioKbps}k`,
          "-movflags",
          "+faststart",
          outputName,
        ],
        -1,
        { signal: input.signal }
      );
      throwIfAborted(input.signal);
      const data = await ffmpeg.readFile(outputName, "binary", {
        signal: input.signal,
      });
      const bytes =
        data instanceof Uint8Array
          ? new Uint8Array(data)
          : new TextEncoder().encode(String(data));
      return new Blob([bytes], { type: "video/mp4" });
    };

    let outputBlob = await runPass(firstPlan.videoKbps, firstPlan.audioKbps);

    if (outputBlob.size > maxOutputBytes) {
      const tighterPlan = planAdaptiveVideoBitrate({
        durationSeconds: input.durationSeconds,
        width: input.width,
        height: input.height,
        maxOutputBytes,
        safetyFactor: 0.8,
      });
      if (ffmpeg.loaded) {
        await ffmpeg.deleteFile(outputName).catch(() => {});
      }
      outputBlob = await runPass(tighterPlan.videoKbps, tighterPlan.audioKbps);
    }

    if (outputBlob.size > maxOutputBytes) {
      throw new Error(
        `Unable to optimize video under ${formatMegabytes(maxOutputBytes)} MB at its original resolution without unacceptable quality loss.`
      );
    }

    const baseName =
      input.file.name.replace(/\.[^.]+$/, "").trim() || "status-video";
    return new File([outputBlob], `${baseName}.mp4`, { type: "video/mp4" });
  } catch (err) {
    if (input.signal?.aborted) {
      throw createAbortError();
    }
    throw err;
  } finally {
    input.signal?.removeEventListener("abort", onAbort);
    ffmpeg.off("progress", onFfmpegProgress);
    if (ffmpeg.loaded) {
      await ffmpeg.deleteFile(inputName).catch(() => {});
      await ffmpeg.deleteFile(outputName).catch(() => {});
    }
    try {
      ffmpeg.terminate();
    } catch {
      // ignore terminate errors
    }
    if (ffmpegInstance === ffmpeg) {
      ffmpegInstance = null;
      ffmpegLoadPromise = null;
    }
  }
}
