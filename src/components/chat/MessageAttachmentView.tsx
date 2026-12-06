"use client";

import { useEffect, useState } from "react";
import {
  Download,
  FileText,
  Film,
  ImageIcon,
  Loader2,
  Lock,
  X,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { resolveAttachmentUrl } from "@/lib/api";
import { decryptMediaArrayBuffer } from "@/lib/e2ee/mediaCrypto";
import { formatAttachmentSize } from "@/lib/imageCompression";
import type { MessageAttachmentMetadata } from "@/types/chat";
import { cn } from "@/lib/utils";

type MessageAttachmentViewProps = {
  attachment?: MessageAttachmentMetadata | null;
  encryptedMedia?: {
    keyBase64: string;
    ivBase64: string;
    sha256Base64: string;
    fileName: string;
    mimeType: string;
    byteSize: number;
  } | null;
  localPreviewUrl?: string;
  isEncrypted?: boolean;
  decryptionError?: string | null;
  isImage?: boolean;
  isMine: boolean;
  isSending?: boolean;
};

function isValidAttachmentSrc(url: string | null | undefined): url is string {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  return /^(https?:\/\/|blob:|data:|\/)/i.test(trimmed);
}

export default function MessageAttachmentView({
  attachment,
  encryptedMedia = null,
  localPreviewUrl,
  isEncrypted = false,
  decryptionError = null,
  isImage = false,
  isMine,
  isSending = false,
}: MessageAttachmentViewProps) {
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [decryptedUrl, setDecryptedUrl] = useState<string | null>(null);
  const [decrypting, setDecrypting] = useState(false);
  const [decryptError, setDecryptError] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState(false);

  const remoteUrl = attachment?.url ? resolveAttachmentUrl(attachment.url) : "";
  const mediaKey = encryptedMedia?.keyBase64 ?? "";
  const mediaIv = encryptedMedia?.ivBase64 ?? "";
  const mediaSha = encryptedMedia?.sha256Base64 ?? "";
  const mediaMime = encryptedMedia?.mimeType || "application/octet-stream";

  useEffect(() => {
    if (localPreviewUrl || !encryptedMedia || !remoteUrl) return;
    if (!mediaKey || !mediaIv) {
      setDecryptError("Missing encryption key or IV for this attachment");
      return;
    }

    let active = true;
    let createdUrl: string | null = null;
    setDecrypting(true);
    setDecryptError(null);

    void fetch(remoteUrl, { credentials: "include" })
      .then((res) => {
        if (!res.ok) throw new Error(`Download failed (${res.status})`);
        return res.arrayBuffer();
      })
      .then((cipherBuf) =>
        decryptMediaArrayBuffer(cipherBuf, mediaKey, mediaIv, mediaSha || undefined)
      )
      .then((plainBuf) => {
        if (!active) return;
        const blob = new Blob([plainBuf], { type: mediaMime });
        createdUrl = URL.createObjectURL(blob);
        setDecryptedUrl(createdUrl);
      })
      .catch((err) => {
        if (active) {
          setDecryptError(
            err instanceof Error ? err.message : "Unable to decrypt attachment"
          );
        }
      })
      .finally(() => {
        if (active) setDecrypting(false);
      });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
      setDecryptedUrl(null);
    };
  }, [localPreviewUrl, encryptedMedia, mediaKey, mediaIv, mediaSha, mediaMime, remoteUrl]);

  const effectiveEncrypted = Boolean(isEncrypted || encryptedMedia);
  const srcUrl =
    localPreviewUrl || (effectiveEncrypted ? decryptedUrl || "" : remoteUrl);
  const validSrcUrl = isValidAttachmentSrc(srcUrl) ? srcUrl.trim() : null;
  const rawDownloadHref =
    localPreviewUrl || encryptedMedia
      ? validSrcUrl || ""
      : remoteUrl
        ? `${remoteUrl}${remoteUrl.includes("?") ? "&" : "?"}download=1`
        : "";
  const validDownloadHref = isValidAttachmentSrc(rawDownloadHref)
    ? rawDownloadHref.trim()
    : null;
  const mime = encryptedMedia?.mimeType || attachment?.mimeType || "";
  const isImg = isImage || mime.startsWith("image/");
  const isVideo = mime.startsWith("video/");
  const isPdf = mime === "application/pdf";
  const fileName = encryptedMedia?.fileName || attachment?.fileName || "Attachment";
  const byteSize = encryptedMedia?.byteSize ?? attachment?.byteSize ?? 0;

  useEffect(() => {
    setMediaError(false);
  }, [validSrcUrl]);

  if (decrypting) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-border/60 bg-surface-muted/40 px-3 py-2 text-xs text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" />
        <Lock className="size-3 text-emerald-500" />
        <span>Decrypting attachment...</span>
      </div>
    );
  }

  const effectiveDecryptError =
    decryptError ||
    decryptionError ||
    (effectiveEncrypted && !localPreviewUrl && !encryptedMedia
      ? "Missing decryption keys for this attachment"
      : null);

  if (effectiveDecryptError) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
        <Lock className="size-3.5 shrink-0" />
        <span>{effectiveDecryptError}</span>
      </div>
    );
  }

  if (!validSrcUrl && !attachment) return null;

  if (isImg) {
    if (!validSrcUrl || mediaError) {
      const isPendingDecrypt = Boolean(encryptedMedia && remoteUrl && !mediaError);
      return (
        <div
          className={cn(
            "flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs",
            isMine
              ? "border-black/10 bg-black/5 text-bubble-out-foreground/80 dark:border-white/10 dark:bg-white/10"
              : "border-border bg-surface-muted/70 text-muted-foreground"
          )}
        >
          {isPendingDecrypt || isSending ? (
            <Loader2 className="size-4 shrink-0 animate-spin" />
          ) : (
            <ImageIcon className="size-4 shrink-0" />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{fileName}</p>
            <p className="text-[11px] opacity-75">
              {isPendingDecrypt
                ? "Loading encrypted image..."
                : isSending
                  ? "Uploading image..."
                  : mediaError
                    ? "Unable to load image preview"
                    : "Image unavailable"}
            </p>
          </div>
          {validDownloadHref && mediaError && (
            <a
              href={validDownloadHref}
              download={fileName}
              aria-label={`Download ${fileName}`}
              className="inline-flex size-7 shrink-0 items-center justify-center rounded-full hover:bg-black/10 dark:hover:bg-white/10"
            >
              <Download className="size-3.5" />
            </a>
          )}
        </div>
      );
    }

    return (
      <>
        <div className="group/img relative overflow-hidden rounded-xl">
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            className="block w-full cursor-zoom-in overflow-hidden rounded-xl focus:outline-none"
            aria-label={`View image ${fileName}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={validSrcUrl}
              alt={fileName}
              loading="lazy"
              onError={() => setMediaError(true)}
              className="max-h-72 w-full max-w-xs rounded-xl object-cover transition-transform duration-200 group-hover/img:scale-[1.01]"
            />
          </button>
          {isSending && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/35 text-xs font-medium text-white backdrop-blur-[1px]">
              Uploading...
            </div>
          )}
        </div>

        <Dialog open={lightboxOpen} onOpenChange={setLightboxOpen}>
          <DialogContent
            showCloseButton={false}
            className="max-w-4xl border-none bg-black/95 p-2 text-white shadow-2xl sm:p-4"
          >
            <DialogTitle className="sr-only">{fileName}</DialogTitle>
            <div className="flex items-center justify-between gap-2 pb-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-white">
                  {fileName}
                </p>
                {byteSize > 0 && (
                  <p className="text-xs text-white/60">
                    {formatAttachmentSize(byteSize)}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                {validDownloadHref && (
                  <a
                    href={validDownloadHref}
                    download={fileName}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white/10 px-3 text-xs font-medium text-white transition-colors hover:bg-white/20"
                  >
                    <Download className="size-3.5" />
                    Download
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setLightboxOpen(false)}
                  className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
                  aria-label="Close viewer"
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>
            <div className="flex max-h-[80vh] items-center justify-center overflow-auto">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={validSrcUrl}
                alt={fileName}
                onError={() => setMediaError(true)}
                className="max-h-[78vh] w-auto rounded-lg object-contain"
              />
            </div>
          </DialogContent>
        </Dialog>
      </>
    );
  }

  if (isVideo) {
    if (!validSrcUrl || mediaError) {
      return (
        <div
          className={cn(
            "flex items-center gap-3 rounded-xl border px-3 py-2.5",
            isMine
              ? "border-black/10 bg-black/5 dark:border-white/10 dark:bg-white/10"
              : "border-border bg-surface-muted/70"
          )}
        >
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/20 text-foreground">
            <Film className="size-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{fileName}</p>
            <p className="text-[11px] opacity-70">
              {mediaError
                ? "Unable to play video"
                : byteSize > 0
                  ? formatAttachmentSize(byteSize)
                  : "Video"}
            </p>
          </div>
          {validDownloadHref && (
            <a
              href={validDownloadHref}
              download={fileName}
              aria-label={`Download ${fileName}`}
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-full hover:bg-black/10 dark:hover:bg-white/10"
            >
              <Download className="size-4" />
            </a>
          )}
        </div>
      );
    }

    return (
      <div className="relative overflow-hidden rounded-xl bg-black/90">
        <video
          src={validSrcUrl}
          controls
          playsInline
          preload="metadata"
          onError={() => setMediaError(true)}
          className="max-h-72 w-full max-w-xs rounded-xl"
        />
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] text-white/80">
          <span className="flex min-w-0 items-center gap-1 truncate">
            <Film className="size-3 shrink-0" />
            <span className="truncate">{fileName}</span>
          </span>
          <div className="flex shrink-0 items-center gap-2">
            {byteSize > 0 && <span>{formatAttachmentSize(byteSize)}</span>}
            {validDownloadHref && (
              <a
                href={validDownloadHref}
                download={fileName}
                aria-label={`Download ${fileName}`}
                title="Download video"
                className="inline-flex items-center justify-center rounded-full p-1 text-white/80 transition-colors hover:bg-white/15 hover:text-white"
              >
                <Download className="size-3.5" />
              </a>
            )}
          </div>
        </div>
      </div>
    );
  }

  const fileCardContent = (
    <>
      <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/20 text-foreground">
        <FileText className="size-5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{fileName}</p>
        <p className="text-[11px] opacity-70">
          {isPdf ? "PDF • " : ""}
          {byteSize > 0 ? formatAttachmentSize(byteSize) : "File"}
          {isSending ? " • Uploading..." : ""}
        </p>
      </div>
      {validDownloadHref && <Download className="size-4 shrink-0 opacity-70" />}
    </>
  );

  if (!validDownloadHref) {
    return (
      <div
        className={cn(
          "flex items-center gap-3 rounded-xl border px-3 py-2.5",
          isMine
            ? "border-black/10 bg-black/5 dark:border-white/10 dark:bg-white/10"
            : "border-border bg-surface-muted/70"
        )}
      >
        {fileCardContent}
      </div>
    );
  }

  return (
    <a
      href={validDownloadHref}
      download={fileName}
      className={cn(
        "flex items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors",
        isMine
          ? "border-black/10 bg-black/5 hover:bg-black/10 dark:border-white/10 dark:bg-white/10 dark:hover:bg-white/15"
          : "border-border bg-surface-muted/70 hover:bg-surface-muted"
      )}
    >
      {fileCardContent}
    </a>
  );
}
