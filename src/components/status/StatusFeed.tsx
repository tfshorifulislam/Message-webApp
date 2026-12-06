"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Globe,
  ImagePlus,
  Loader2,
  MessageCircle,
  Plus,
  RefreshCw,
  Trash2,
  Type,
  Upload,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CallinkMark } from "@/components/brand/CallinkLogo";
import {
  createImageStatus,
  createTextStatus,
  deleteStatus,
  getPublicStatuses,
  resolveStatusImageUrl,
} from "@/lib/api";
import type { StatusItem } from "@/types/chat";
import { cn } from "@/lib/utils";

const STATUS_BG_COLORS = [
  "#1f2c34",
  "#273a48",
  "#1b4332",
  "#4a1942",
  "#7c2d12",
  "#1e3a8a",
  "#3f3f46",
];

const MAX_STATUS_IMAGE_BYTES = 10 * 1024 * 1024;
const PAGE_SIZE = 8;

function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 60) return "Just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function StatusSlide({
  status,
  isMine,
  isDeleting,
  onDelete,
}: {
  status: StatusItem;
  isMine: boolean;
  isDeleting: boolean;
  onDelete: (statusId: string) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const resolvedImageUrl =
    status.type === "image" && status.imageUrl
      ? resolveStatusImageUrl(status.imageUrl)
      : null;

  return (
    <div className="relative flex h-dvh w-full shrink-0 snap-start snap-always items-center justify-center px-0 py-0 sm:px-4 sm:py-4">
      <div
        className="relative flex h-full w-full flex-col overflow-hidden bg-[#111b21] sm:max-h-[860px] sm:max-w-[460px] sm:rounded-3xl sm:border sm:border-white/12 sm:shadow-2xl"
        style={
          status.type === "text"
            ? { backgroundColor: status.backgroundColor || "#1f2c34" }
            : undefined
        }
      >
        {/* Content layer */}
        {status.type === "image" ? (
          <div className="relative flex min-h-0 flex-1 items-center justify-center bg-black">
            {resolvedImageUrl && !imgFailed ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={resolvedImageUrl}
                  alt=""
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-35 blur-2xl"
                />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={resolvedImageUrl}
                  alt={status.textContent || `${status.author.name}'s status`}
                  onError={() => setImgFailed(true)}
                  className="relative z-10 max-h-full max-w-full object-contain"
                />
              </>
            ) : (
              <div className="flex flex-col items-center gap-2 px-6 text-center text-white/70">
                <AlertCircle className="size-8" />
                <p className="text-sm font-medium">Unable to load image</p>
              </div>
            )}
          </div>
        ) : (
          <div className="relative flex min-h-0 flex-1 items-center justify-center px-8 py-24">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(255,255,255,0.12),transparent_60%)]"
            />
            <p className="relative z-10 max-h-full overflow-y-auto whitespace-pre-wrap break-words text-center text-2xl font-semibold leading-snug tracking-tight text-white sm:text-3xl">
              {status.textContent}
            </p>
          </div>
        )}

        {/* Top Author Gradient Bar */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 bg-gradient-to-b from-black/75 via-black/35 to-transparent px-4 pb-10 pt-16 sm:pt-5">
          <div className="pointer-events-auto flex min-w-0 items-center gap-2.5">
            <Avatar className="size-10 shrink-0 ring-2 ring-primary/80">
              <AvatarImage
                src={status.author.avatarUrl ?? undefined}
                alt={status.author.name}
              />
              <AvatarFallback className="bg-white/15 text-xs font-semibold text-white">
                {status.author.name.slice(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <p className="truncate text-sm font-semibold text-white">
                  {status.author.name}
                </p>
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-white/15 px-1.5 py-0.5 text-[10px] font-medium text-white/90">
                  <Globe className="size-2.5" />
                  Public
                </span>
              </div>
              <p className="truncate text-xs text-white/70">
                @{status.author.username} · {formatRelativeTime(status.createdAt)}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {!isMine && (
              <Link
                href={`/?chat=${encodeURIComponent(`@${status.author.username}`)}`}
                aria-label={`Chat with ${status.author.name}`}
                title={`Chat with ${status.author.name}`}
                className="pointer-events-auto inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-3 text-xs font-semibold text-primary-foreground shadow-md transition-transform hover:scale-105 hover:bg-primary/90 active:scale-95"
              >
                <MessageCircle className="size-3.5" />
                <span>Chat</span>
              </Link>
            )}
            {isMine && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={isDeleting}
                onClick={() => onDelete(status.id)}
                aria-label="Delete status"
                title="Delete status"
                className="pointer-events-auto size-9 shrink-0 cursor-pointer rounded-full bg-black/45 text-white/85 backdrop-blur-md hover:bg-rose-600 hover:text-white"
              >
                {isDeleting ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Trash2 className="size-4" />
                )}
              </Button>
            )}
          </div>
        </div>

        {/* Bottom Caption Overlay for Image Status */}
        {status.type === "image" && status.textContent && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/85 via-black/50 to-transparent px-5 pb-6 pt-12">
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-white">
              {status.textContent}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export default function StatusFeed({
  currentUserId,
}: {
  currentUserId: string;
}) {
  const [items, setItems] = useState<StatusItem[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [activeIndex, setActiveIndex] = useState(0);
  const [onlyMine, setOnlyMine] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Create Status Dialog state
  const [createOpen, setCreateOpen] = useState(false);
  const [createMode, setCreateMode] = useState<"text" | "image">("text");
  const [textContent, setTextContent] = useState("");
  const [backgroundColor, setBackgroundColor] = useState(STATUS_BG_COLORS[0]);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [imageCaption, setImageCaption] = useState("");
  const [uploadProgress, setUploadProgress] = useState(0);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const feedRef = useRef<HTMLDivElement | null>(null);
  const loadingMoreRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const hasMore = page < totalPages;

  const loadInitial = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await getPublicStatuses({
        page: 1,
        limit: PAGE_SIZE,
        userId: onlyMine ? currentUserId : undefined,
      });
      setItems(res.items);
      setPage(res.pagination.page);
      setTotalPages(res.pagination.totalPages);
      setActiveIndex(0);
      if (feedRef.current) {
        feedRef.current.scrollTop = 0;
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load statuses"
      );
    } finally {
      setIsLoading(false);
    }
  }, [currentUserId, onlyMine]);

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
        userId: onlyMine ? currentUserId : undefined,
      });
      setItems((prev) => {
        const seen = new Set(prev.map((s) => s.id));
        const next = res.items.filter((s) => !seen.has(s.id));
        return [...prev, ...next];
      });
      setPage(res.pagination.page);
      setTotalPages(res.pagination.totalPages);
    } catch {
      // Non-fatal pagination error; user can scroll again
    } finally {
      loadingMoreRef.current = false;
      setIsLoadingMore(false);
    }
  }, [currentUserId, onlyMine, page, totalPages]);

  const scrollToIndex = useCallback(
    (idx: number) => {
      const container = feedRef.current;
      if (!container) return;
      const clamped = Math.max(0, Math.min(items.length - 1, idx));
      const slideHeight = container.clientHeight;
      container.scrollTo({
        top: clamped * slideHeight,
        behavior: "smooth",
      });
    },
    [items.length]
  );

  const handleScroll = useCallback(() => {
    const container = feedRef.current;
    if (!container || container.clientHeight === 0) return;
    const idx = Math.round(container.scrollTop / container.clientHeight);
    setActiveIndex(idx);
    if (hasMore && idx >= items.length - 2) {
      void loadMore();
    }
  }, [hasMore, items.length, loadMore]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (createOpen) return;
      if (e.key === "ArrowDown" || e.key === "j") {
        e.preventDefault();
        scrollToIndex(activeIndex + 1);
      } else if (e.key === "ArrowUp" || e.key === "k") {
        e.preventDefault();
        scrollToIndex(activeIndex - 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeIndex, createOpen, scrollToIndex]);

  useEffect(() => {
    return () => {
      if (imagePreviewUrl) {
        URL.revokeObjectURL(imagePreviewUrl);
      }
    };
  }, [imagePreviewUrl]);

  const resetCreateModal = () => {
    setTextContent("");
    setBackgroundColor(STATUS_BG_COLORS[0]);
    setImageFile(null);
    if (imagePreviewUrl) {
      URL.revokeObjectURL(imagePreviewUrl);
      setImagePreviewUrl(null);
    }
    setImageCaption("");
    setUploadProgress(0);
    setCreateError(null);
  };

  const handleSelectImageFile = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.type === "image/svg+xml") {
      setCreateError("Please select a JPEG, PNG, WebP, GIF, or HEIC image.");
      return;
    }
    if (file.size > MAX_STATUS_IMAGE_BYTES) {
      setCreateError("Image exceeds the 10 MB limit.");
      return;
    }
    if (imagePreviewUrl) {
      URL.revokeObjectURL(imagePreviewUrl);
    }
    setCreateError(null);
    setImageFile(file);
    setImagePreviewUrl(URL.createObjectURL(file));
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setCreateError(null);
    setCreating(true);
    try {
      let created: StatusItem;
      if (createMode === "text") {
        if (!textContent.trim()) {
          setCreateError("Please enter some text for your status.");
          setCreating(false);
          return;
        }
        created = await createTextStatus({
          textContent: textContent.trim(),
          backgroundColor,
        });
      } else {
        if (!imageFile) {
          setCreateError("Please select an image to upload.");
          setCreating(false);
          return;
        }
        setUploadProgress(5);
        created = await createImageStatus(
          {
            file: imageFile,
            fileName: imageFile.name,
            mimeType: imageFile.type || "image/jpeg",
            caption: imageCaption.trim() || undefined,
          },
          (pct) => setUploadProgress(pct)
        );
      }

      setItems((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
      setActiveIndex(0);
      if (feedRef.current) {
        feedRef.current.scrollTo({ top: 0, behavior: "smooth" });
      }
      resetCreateModal();
      setCreateOpen(false);
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : "Failed to publish status"
      );
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (statusId: string) => {
    if (deletingId) return;
    setDeletingId(statusId);
    try {
      await deleteStatus(statusId);
      setItems((prev) => {
        const next = prev.filter((s) => s.id !== statusId);
        setActiveIndex((idx) =>
          next.length === 0 ? 0 : Math.min(idx, next.length - 1)
        );
        return next;
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to delete status"
      );
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-[#0b141a] text-white">
      {/* Top Floating Header */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center justify-between gap-2 px-3 py-3 sm:px-6">
        <div className="pointer-events-auto flex items-center gap-2">
          <Link
            href="/"
            className="inline-flex size-9 items-center justify-center rounded-full border border-white/15 bg-black/50 text-white backdrop-blur-md transition-colors hover:bg-white/15"
            aria-label="Back to chats"
            title="Back to chats"
          >
            <ArrowLeft className="size-4" />
          </Link>
          <div className="flex items-center gap-2 rounded-full border border-white/12 bg-black/45 px-3 py-1.5 backdrop-blur-md">
            <CallinkMark className="size-5 rounded-md" />
            <span className="text-sm font-semibold tracking-tight">Status</span>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => setOnlyMine((prev) => !prev)}
            className={cn(
              "h-9 cursor-pointer rounded-full border px-3 text-xs font-semibold backdrop-blur-md transition-colors",
              onlyMine
                ? "border-primary bg-primary text-primary-foreground"
                : "border-white/15 bg-black/50 text-white/85 hover:bg-white/15"
            )}
          >
            {onlyMine ? "My Status" : "All Public"}
          </button>

          <Button
            type="button"
            size="sm"
            onClick={() => {
              resetCreateModal();
              setCreateOpen(true);
            }}
            className="h-9 cursor-pointer gap-1.5 rounded-full bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-lg hover:bg-primary/90"
          >
            <Plus className="size-4" />
            <span className="hidden sm:inline">Add Status</span>
          </Button>
        </div>
      </header>

      {/* Main Content */}
      {isLoading ? (
        <div className="flex h-full flex-col items-center justify-center gap-3">
          <Loader2 className="size-8 animate-spin text-primary" />
          <p className="text-sm text-white/70">Loading statuses...</p>
        </div>
      ) : error ? (
        <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
          <div className="flex size-14 items-center justify-center rounded-full bg-rose-500/15 text-rose-300">
            <AlertCircle className="size-7" />
          </div>
          <div>
            <p className="text-base font-semibold">Unable to load statuses</p>
            <p className="mt-1 max-w-xs text-sm text-white/65">{error}</p>
          </div>
          <Button
            type="button"
            onClick={() => void loadInitial()}
            className="cursor-pointer gap-2 rounded-full bg-primary text-primary-foreground hover:bg-primary/90"
          >
            <RefreshCw className="size-4" />
            Try again
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
          <CallinkMark className="size-12 rounded-2xl shadow-lg" />
          <div>
            <p className="text-lg font-semibold">
              {onlyMine ? "You haven't posted a status yet" : "No public statuses yet"}
            </p>
            <p className="mt-1 max-w-xs text-sm text-white/65">
              Share a text update or photo — public statuses stay visible for 24 hours.
            </p>
          </div>
          <Button
            type="button"
            onClick={() => {
              resetCreateModal();
              setCreateOpen(true);
            }}
            className="cursor-pointer gap-2 rounded-full bg-primary px-5 text-primary-foreground hover:bg-primary/90"
          >
            <Plus className="size-4" />
            Create Status
          </Button>
        </div>
      ) : (
        <>
          <div
            ref={feedRef}
            onScroll={handleScroll}
            className="h-dvh w-full snap-y snap-mandatory overflow-y-auto scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {items.map((status) => (
              <StatusSlide
                key={status.id}
                status={status}
                isMine={status.userId === currentUserId}
                isDeleting={deletingId === status.id}
                onDelete={(id) => void handleDelete(id)}
              />
            ))}

            {isLoadingMore && (
              <div className="flex h-24 items-center justify-center">
                <Loader2 className="size-5 animate-spin text-primary" />
              </div>
            )}
          </div>

          {/* Desktop Up/Down Navigation Controls */}
          <div className="pointer-events-none fixed right-6 top-1/2 z-30 hidden -translate-y-1/2 flex-col items-center gap-2 md:flex">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={activeIndex <= 0}
              onClick={() => scrollToIndex(activeIndex - 1)}
              aria-label="Previous status"
              className="pointer-events-auto size-10 cursor-pointer rounded-full border border-white/15 bg-black/50 text-white backdrop-blur-md hover:bg-white/15 disabled:opacity-30"
            >
              <ChevronUp className="size-5" />
            </Button>
            <span className="text-[11px] font-medium tabular-nums text-white/60">
              {activeIndex + 1}/{items.length}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={activeIndex >= items.length - 1 && !hasMore}
              onClick={() => scrollToIndex(activeIndex + 1)}
              aria-label="Next status"
              className="pointer-events-auto size-10 cursor-pointer rounded-full border border-white/15 bg-black/50 text-white backdrop-blur-md hover:bg-white/15 disabled:opacity-30"
            >
              <ChevronDown className="size-5" />
            </Button>
          </div>
        </>
      )}

      {/* Create Status Modal (Text or Image only) */}
      <Dialog
        open={createOpen}
        onOpenChange={(open) => {
          if (!open) resetCreateModal();
          setCreateOpen(open);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New Status</DialogTitle>
            <DialogDescription>
              Share a public text or image status. Visible for 24 hours.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-muted p-1">
              <button
                type="button"
                onClick={() => {
                  setCreateMode("text");
                  setCreateError(null);
                }}
                className={cn(
                  "flex cursor-pointer items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors",
                  createMode === "text"
                    ? "bg-surface text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Type className="size-3.5" />
                Text
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreateMode("image");
                  setCreateError(null);
                }}
                className={cn(
                  "flex cursor-pointer items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors",
                  createMode === "image"
                    ? "bg-surface text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <ImagePlus className="size-3.5" />
                Image
              </button>
            </div>

            {createMode === "text" ? (
              <div className="space-y-3">
                <div
                  className="flex min-h-44 items-center justify-center rounded-2xl p-5 transition-colors"
                  style={{ backgroundColor }}
                >
                  <textarea
                    value={textContent}
                    onChange={(e) => setTextContent(e.target.value)}
                    maxLength={700}
                    rows={4}
                    placeholder="Type a status..."
                    className="w-full resize-none bg-transparent text-center text-lg font-semibold text-white placeholder:text-white/50 focus:outline-none"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {STATUS_BG_COLORS.map((color) => (
                      <button
                        key={color}
                        type="button"
                        onClick={() => setBackgroundColor(color)}
                        aria-label={`Select color ${color}`}
                        className={cn(
                          "size-6 cursor-pointer rounded-full border-2 transition-transform hover:scale-110",
                          backgroundColor === color
                            ? "border-primary scale-110"
                            : "border-transparent"
                        )}
                        style={{ backgroundColor: color }}
                      />
                    ))}
                  </div>
                  <span className="text-[11px] tabular-nums text-muted-foreground">
                    {textContent.length}/700
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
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
                {imagePreviewUrl ? (
                  <div className="relative overflow-hidden rounded-2xl bg-black">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={imagePreviewUrl}
                      alt="Status preview"
                      className="max-h-60 w-full object-contain"
                    />
                    <div className="absolute bottom-2 right-2 flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => fileInputRef.current?.click()}
                        className="h-7 cursor-pointer rounded-full text-xs"
                      >
                        Change
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        onClick={() => {
                          if (imagePreviewUrl) {
                            URL.revokeObjectURL(imagePreviewUrl);
                          }
                          setImagePreviewUrl(null);
                          setImageFile(null);
                        }}
                        className="h-7 cursor-pointer rounded-full text-xs"
                      >
                        Remove
                      </Button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex h-44 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border bg-muted/40 text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground"
                  >
                    <Upload className="size-6" />
                    <span className="text-xs font-medium">
                      Click to choose an image (max 10 MB)
                    </span>
                  </button>
                )}

                <input
                  type="text"
                  value={imageCaption}
                  onChange={(e) => setImageCaption(e.target.value)}
                  maxLength={700}
                  placeholder="Add a caption (optional)"
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                />

                {creating && uploadProgress > 0 && (
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full bg-primary transition-all duration-150"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                )}
              </div>
            )}

            {createError && (
              <p className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {createError}
              </p>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
                disabled={creating}
                className="cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={creating}
                className="cursor-pointer bg-primary text-primary-foreground hover:bg-primary/90"
              >
                {creating ? (
                  <>
                    <Loader2 className="mr-1.5 size-4 animate-spin" />
                    Publishing...
                  </>
                ) : (
                  "Publish Status"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
