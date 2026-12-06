"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  CircleDot,
  Globe,
  ImagePlus,
  Loader2,
  MessageCircle,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  createImageStatus,
  createTextStatus,
  deleteStatus,
  getPublicStatuses,
  resolveStatusImageUrl,
} from "@/lib/api";
import type { AuthUser, StatusAuthor, StatusItem } from "@/types/chat";
import { cn } from "@/lib/utils";

const MAX_STATUS_IMAGE_BYTES = 10 * 1024 * 1024;
const PAGE_SIZE = 10;

function formatTimelineTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 60) return "now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function StatusPostRow({
  status,
  isMine,
  isDeleting,
  isOpeningChat,
  onDelete,
  onOpenImage,
  onOpenChat,
}: {
  status: StatusItem;
  isMine: boolean;
  isDeleting: boolean;
  isOpeningChat: boolean;
  onDelete: (statusId: string) => void;
  onOpenImage: (url: string, alt: string) => void;
  onOpenChat?: (author: StatusAuthor) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const resolvedImageUrl =
    status.type === "image" && status.imageUrl
      ? resolveStatusImageUrl(status.imageUrl)
      : null;

  return (
    <article className="flex gap-3 px-4 py-3.5 transition-colors hover:bg-muted/35">
      <Avatar className="size-10 shrink-0 ring-1 ring-border">
        <AvatarImage
          src={status.author.avatarUrl ?? undefined}
          alt={status.author.name}
        />
        <AvatarFallback className="bg-primary/15 text-xs font-semibold text-foreground">
          {status.author.name.slice(0, 2).toUpperCase()}
        </AvatarFallback>
      </Avatar>

      <div className="min-w-0 flex-1">
        {/* Post Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span className="truncate text-[15px] font-bold text-foreground">
              {status.author.name}
            </span>
            <span className="truncate text-sm text-muted-foreground">
              @{status.author.username}
            </span>
            <span className="text-sm text-muted-foreground">·</span>
            <time
              dateTime={status.createdAt}
              title={new Date(status.createdAt).toLocaleString()}
              className="shrink-0 text-sm text-muted-foreground"
            >
              {formatTimelineTime(status.createdAt)}
            </time>
          </div>

          {isMine && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={isDeleting}
              onClick={() => onDelete(status.id)}
              aria-label="Delete status"
              title="Delete status"
              className="size-8 shrink-0 cursor-pointer rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
            >
              {isDeleting ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Trash2 className="size-4" />
              )}
            </Button>
          )}
        </div>

        {/* Text Content */}
        {status.textContent && (
          <p className="mt-1 whitespace-pre-wrap break-words text-[15px] leading-relaxed text-foreground">
            {status.textContent}
          </p>
        )}

        {/* Image Content */}
        {status.type === "image" && (
          <div className="mt-2.5 overflow-hidden rounded-2xl border border-border bg-muted/25">
            {resolvedImageUrl && !imgFailed ? (
              <button
                type="button"
                onClick={() =>
                  onOpenImage(
                    resolvedImageUrl,
                    status.textContent || `${status.author.name}'s status`
                  )
                }
                className="block w-full cursor-zoom-in focus:outline-none"
                aria-label="View full image"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={resolvedImageUrl}
                  alt={status.textContent || `${status.author.name}'s status`}
                  loading="lazy"
                  onError={() => setImgFailed(true)}
                  className="max-h-[480px] w-full object-contain"
                />
              </button>
            ) : (
              <div className="flex h-44 items-center justify-center gap-2 text-xs text-muted-foreground">
                <AlertCircle className="size-4" />
                <span>Unable to load image</span>
              </div>
            )}
          </div>
        )}

        {/* Post Footer */}
        <div className="mt-2.5 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Globe className="size-3.5" />
            Public · 24h
          </span>

          {!isMine &&
            (onOpenChat ? (
              <button
                type="button"
                disabled={isOpeningChat}
                onClick={() => onOpenChat(status.author)}
                aria-label={`Chat with ${status.author.name}`}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-semibold text-foreground transition-colors hover:border-primary/60 hover:bg-primary/15 disabled:opacity-60"
              >
                {isOpeningChat ? (
                  <Loader2 className="size-3.5 animate-spin text-primary" />
                ) : (
                  <MessageCircle className="size-3.5 text-primary" />
                )}
                <span>Chat</span>
              </button>
            ) : (
              <Link
                href={`/?chat=${encodeURIComponent(`@${status.author.username}`)}`}
                aria-label={`Chat with ${status.author.name}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-semibold text-foreground transition-colors hover:border-primary/60 hover:bg-primary/15"
              >
                <MessageCircle className="size-3.5 text-primary" />
                <span>Chat</span>
              </Link>
            ))}
        </div>
      </div>
    </article>
  );
}

export default function StatusFeed({
  currentUser,
  onBack,
  onOpenChatWithUser,
}: {
  currentUser: AuthUser;
  onBack?: () => void;
  onOpenChatWithUser?: (author: StatusAuthor) => Promise<void> | void;
}) {
  const [items, setItems] = useState<StatusItem[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [onlyMine, setOnlyMine] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [openingChatForId, setOpeningChatForId] = useState<string | null>(null);

  // Inline Composer state
  const [textContent, setTextContent] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [posting, setPosting] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);

  // Lightbox state
  const [lightbox, setLightbox] = useState<{
    url: string;
    alt: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const loadingMoreRef = useRef(false);

  const hasMore = page < totalPages;

  const loadInitial = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await getPublicStatuses({
        page: 1,
        limit: PAGE_SIZE,
        userId: onlyMine ? currentUser.id : undefined,
      });
      setItems(res.items);
      setPage(res.pagination.page);
      setTotalPages(res.pagination.totalPages);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load statuses");
    } finally {
      setIsLoading(false);
    }
  }, [currentUser.id, onlyMine]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current || page >= totalPages) return;
    loadingMoreRef.current = true;
    setIsLoadingMore(true);
    try {
      const nextPage = page + 1;
      const res = await getPublicStatuses({
        page: nextPage,
        limit: PAGE_SIZE,
        userId: onlyMine ? currentUser.id : undefined,
      });
      setItems((prev) => {
        const seen = new Set(prev.map((s) => s.id));
        const next = res.items.filter((s) => !seen.has(s.id));
        return [...prev, ...next];
      });
      setPage(res.pagination.page);
      setTotalPages(res.pagination.totalPages);
    } catch {
      // Non-fatal pagination error
    } finally {
      loadingMoreRef.current = false;
      setIsLoadingMore(false);
    }
  }, [currentUser.id, onlyMine, page, totalPages]);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void loadMore();
        }
      },
      { rootMargin: "200px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loadMore]);

  useEffect(() => {
    return () => {
      if (imagePreviewUrl) {
        URL.revokeObjectURL(imagePreviewUrl);
      }
    };
  }, [imagePreviewUrl]);

  const clearSelectedImage = () => {
    if (imagePreviewUrl) {
      URL.revokeObjectURL(imagePreviewUrl);
    }
    setImagePreviewUrl(null);
    setImageFile(null);
  };

  const handleSelectImageFile = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.type === "image/svg+xml") {
      setComposerError("Please select a JPEG, PNG, WebP, GIF, or HEIC image.");
      return;
    }
    if (file.size > MAX_STATUS_IMAGE_BYTES) {
      setComposerError("Image exceeds the 10 MB limit.");
      return;
    }
    clearSelectedImage();
    setComposerError(null);
    setImageFile(file);
    setImagePreviewUrl(URL.createObjectURL(file));
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (posting) return;
    const trimmed = textContent.trim();
    if (!trimmed && !imageFile) {
      setComposerError("Write something or add an image to post a Status.");
      return;
    }

    setComposerError(null);
    setPosting(true);
    try {
      let created: StatusItem;
      if (imageFile) {
        setUploadProgress(5);
        created = await createImageStatus(
          {
            file: imageFile,
            fileName: imageFile.name,
            mimeType: imageFile.type || "image/jpeg",
            caption: trimmed || undefined,
          },
          (pct) => setUploadProgress(pct)
        );
      } else {
        created = await createTextStatus({ textContent: trimmed });
      }

      setItems((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
      setTextContent("");
      clearSelectedImage();
      setUploadProgress(0);
    } catch (err) {
      setComposerError(
        err instanceof Error ? err.message : "Failed to publish status"
      );
    } finally {
      setPosting(false);
    }
  };

  const handleDelete = async (statusId: string) => {
    if (deletingId) return;
    setDeletingId(statusId);
    try {
      await deleteStatus(statusId);
      setItems((prev) => prev.filter((s) => s.id !== statusId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete status");
    } finally {
      setDeletingId(null);
    }
  };

  const handleOpenChat = async (statusId: string, author: StatusAuthor) => {
    if (!onOpenChatWithUser || openingChatForId) return;
    setOpeningChatForId(statusId);
    try {
      await onOpenChatWithUser(author);
    } finally {
      setOpeningChatForId(null);
    }
  };

  const canPost = Boolean(textContent.trim() || imageFile) && !posting;

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-surface text-foreground">
      {/* Center Timeline Container */}
      <div className="mx-auto flex h-full min-h-0 w-full max-w-[640px] flex-col border-x border-border/60 bg-background/60">
        {/* Sticky Timeline Header */}
        <header className="shrink-0 border-b border-border bg-surface/90 backdrop-blur-md">
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="flex items-center gap-2.5">
              {onBack && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={onBack}
                  aria-label="Back to chats"
                  className="size-8 cursor-pointer rounded-full text-muted-foreground hover:text-foreground md:hidden"
                >
                  <ArrowLeft className="size-4" />
                </Button>
              )}
              <CircleDot className="size-5 text-primary" />
              <h1 className="text-lg font-bold tracking-tight">Status</h1>
            </div>

            <button
              type="button"
              onClick={() => void loadInitial()}
              aria-label="Refresh statuses"
              title="Refresh"
              className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <RefreshCw className={cn("size-4", isLoading && "animate-spin")} />
            </button>
          </div>

          {/* X-style Feed Tabs */}
          <div className="grid grid-cols-2 border-t border-border/60">
            <button
              type="button"
              onClick={() => setOnlyMine(false)}
              className={cn(
                "relative cursor-pointer py-2.5 text-center text-sm font-semibold transition-colors hover:bg-muted/40",
                !onlyMine ? "text-foreground" : "text-muted-foreground"
              )}
            >
              For you
              {!onlyMine && (
                <span className="absolute bottom-0 left-1/2 h-[3px] w-14 -translate-x-1/2 rounded-full bg-primary" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setOnlyMine(true)}
              className={cn(
                "relative cursor-pointer py-2.5 text-center text-sm font-semibold transition-colors hover:bg-muted/40",
                onlyMine ? "text-foreground" : "text-muted-foreground"
              )}
            >
              My Status
              {onlyMine && (
                <span className="absolute bottom-0 left-1/2 h-[3px] w-14 -translate-x-1/2 rounded-full bg-primary" />
              )}
            </button>
          </div>
        </header>

        {/* Scrollable Composer + Feed */}
        <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {/* Inline Status Composer */}
          <form
            onSubmit={handlePublish}
            className="border-b border-border bg-surface/50 px-4 py-3.5"
          >
            <div className="flex gap-3">
              <Avatar className="size-10 shrink-0">
                <AvatarImage
                  src={currentUser.avatarUrl ?? undefined}
                  alt={currentUser.name}
                />
                <AvatarFallback className="bg-primary/20 text-xs font-semibold">
                  {currentUser.name.slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>

              <div className="min-w-0 flex-1">
                <textarea
                  value={textContent}
                  onChange={(e) => setTextContent(e.target.value)}
                  maxLength={700}
                  rows={2}
                  placeholder="What's happening?"
                  className="w-full resize-none bg-transparent py-1.5 text-[15px] leading-relaxed text-foreground placeholder:text-muted-foreground focus:outline-none"
                />

                {imagePreviewUrl && (
                  <div className="relative mt-2 overflow-hidden rounded-2xl border border-border bg-muted/30">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={imagePreviewUrl}
                      alt="Selected status preview"
                      className="max-h-72 w-full object-contain"
                    />
                    <button
                      type="button"
                      onClick={clearSelectedImage}
                      aria-label="Remove image"
                      className="absolute right-2 top-2 inline-flex size-8 cursor-pointer items-center justify-center rounded-full bg-black/70 text-white transition-colors hover:bg-black"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                )}

                {posting && uploadProgress > 0 && (
                  <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full bg-primary transition-all duration-150"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                )}

                {composerError && (
                  <p className="mt-2 rounded-lg bg-destructive/10 px-3 py-1.5 text-xs text-destructive">
                    {composerError}
                  </p>
                )}

                <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                  <div className="flex items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif,image/heic"
                      className="hidden"
                      onChange={(e) => {
                        handleSelectImageFile(e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={posting}
                      onClick={() => fileInputRef.current?.click()}
                      aria-label="Add image"
                      title="Add image"
                      className="size-9 cursor-pointer rounded-full text-primary hover:bg-primary/15"
                    >
                      <ImagePlus className="size-[18px]" />
                    </Button>
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <Globe className="size-3.5" />
                      Public · 24h
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    {textContent.length > 0 && (
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {textContent.length}/700
                      </span>
                    )}
                    <Button
                      type="submit"
                      disabled={!canPost}
                      className="h-9 cursor-pointer rounded-full bg-primary px-4 text-xs font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                    >
                      {posting ? (
                        <>
                          <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                          Posting...
                        </>
                      ) : (
                        "Post Status"
                      )}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </form>

          {/* Feed States */}
          {isLoading ? (
            <div className="flex flex-col items-center justify-center gap-2 py-16 text-muted-foreground">
              <Loader2 className="size-6 animate-spin text-primary" />
              <p className="text-sm">Loading Status timeline...</p>
            </div>
          ) : error ? (
            <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
              <AlertCircle className="size-7 text-destructive" />
              <p className="text-sm font-medium text-foreground">{error}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void loadInitial()}
                className="cursor-pointer rounded-full"
              >
                Try again
              </Button>
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-6 py-16 text-center">
              <CircleDot className="size-8 text-primary" />
              <p className="mt-1 text-base font-bold text-foreground">
                {onlyMine
                  ? "You haven't posted any Status yet"
                  : "No Status posts yet"}
              </p>
              <p className="max-w-xs text-sm text-muted-foreground">
                Share a quick text update or photo above. Public Status posts stay visible for 24 hours.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {items.map((status) => (
                <StatusPostRow
                  key={status.id}
                  status={status}
                  isMine={status.userId === currentUser.id}
                  isDeleting={deletingId === status.id}
                  isOpeningChat={openingChatForId === status.id}
                  onDelete={(id) => void handleDelete(id)}
                  onOpenImage={(url, alt) => setLightbox({ url, alt })}
                  onOpenChat={
                    onOpenChatWithUser
                      ? (author) => void handleOpenChat(status.id, author)
                      : undefined
                  }
                />
              ))}

              <div ref={sentinelRef} className="h-4" />

              {isLoadingMore && (
                <div className="flex items-center justify-center py-6">
                  <Loader2 className="size-5 animate-spin text-primary" />
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Image Lightbox */}
      <Dialog
        open={Boolean(lightbox)}
        onOpenChange={(open) => {
          if (!open) setLightbox(null);
        }}
      >
        <DialogContent className="max-w-4xl border-none bg-black/95 p-2 text-white sm:p-4">
          <DialogTitle className="sr-only">
            {lightbox?.alt || "Status image"}
          </DialogTitle>
          {lightbox && (
            <div className="flex max-h-[85vh] items-center justify-center overflow-auto">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={lightbox.url}
                alt={lightbox.alt}
                className="max-h-[82vh] w-auto rounded-lg object-contain"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
