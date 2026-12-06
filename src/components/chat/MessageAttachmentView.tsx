"use client";

import { useEffect, useState } from "react";
import { Download, FileText, Film, Loader2, Lock, X } from "lucide-react";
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
  isImage?: boolean;
  isMine: boolean;
  isSending?: boolean;
};

export default function MessageAttachmentView({
  attachment,
  encryptedMedia = null,
  localPreviewUrl,
  isImage = false,
  isMine,
  isSending = false,
}: MessageAttachmentViewProps) {
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [decryptedUrl, setDecryptedUrl] = useState<string | null>(null);
  const [decrypting, setDecrypting] = useState(false);
  const [decryptError, setDecryptError] = useState<string | null>(null);

  const remoteUrl = attachment?.url ? resolveAttachmentUrl(attachment.url) : "";

  useEffect(() => {
    if (localPreviewUrl || !encryptedMedia || !remoteUrl) return;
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
        decryptMediaArrayBuffer(
          cipherBuf,
          encryptedMedia.keyBase64,
          encryptedMedia.ivBase64,
          encryptedMedia.sha256Base64
        )
      )
      .then((plainBuf) => {
        if (!active) return;
        const blob = new Blob([plainBuf], { type: encryptedMedia.mimeType });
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
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [encryptedMedia, localPreviewUrl, remoteUrl]);

  const srcUrl = localPreviewUrl || (encryptedMedia ? decryptedUrl || "" : remoteUrl);
  const mime = encryptedMedia?.mimeType || attachment?.mimeType || "";
  const isImg = isImage || mime.startsWith("image/");
  const isVideo = mime.startsWith("video/");
  const fileName = encryptedMedia?.fileName || attachment?.fileName || "Attachment";
  const byteSize = encryptedMedia?.byteSize ?? attachment?.byteSize ?? 0;

  if (decrypting) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-border/60 bg-surface-muted/40 px-3 py-2 text-xs text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" />
        <Lock className="size-3 text-emerald-500" />
        <span>Decrypting attachment...</span>
      </div>
    );
  }

  if (decryptError) {
    return (
      <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
        {decryptError}
      </div>
    );
  }

  if (!srcUrl && !attachment) return null;

  if (isImg) {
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
              src={srcUrl}
              alt={fileName}
              loading="lazy"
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
                {srcUrl && (
                  <a
                    href={srcUrl}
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
                src={srcUrl}
                alt={fileName}
                className="max-h-[78vh] w-auto rounded-lg object-contain"
              />
            </div>
          </DialogContent>
        </Dialog>
      </>
    );
  }

  if (isVideo) {
    return (
      <div className="relative overflow-hidden rounded-xl bg-black/90">
        <video
          src={srcUrl}
          controls
          preload="metadata"
          className="max-h-72 w-full max-w-xs rounded-xl"
        />
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] text-white/80">
          <span className="flex items-center gap-1 truncate">
            <Film className="size-3 shrink-0" />
            {fileName}
          </span>
          {byteSize > 0 && (
            <span className="shrink-0">{formatAttachmentSize(byteSize)}</span>
          )}
        </div>
      </div>
    );
  }

  return (
    <a
      href={srcUrl}
      download={fileName}
      className={cn(
        "flex items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors",
        isMine
          ? "border-black/10 bg-black/5 hover:bg-black/10 dark:border-white/10 dark:bg-white/10 dark:hover:bg-white/15"
          : "border-border bg-surface-muted/70 hover:bg-surface-muted"
      )}
    >
      <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/20 text-foreground">
        <FileText className="size-5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{fileName}</p>
        <p className="text-[11px] opacity-70">
          {byteSize > 0 ? formatAttachmentSize(byteSize) : "File"}
          {isSending ? " • Uploading..." : ""}
        </p>
      </div>
      <Download className="size-4 shrink-0 opacity-70" />
    </a>
  );
}
