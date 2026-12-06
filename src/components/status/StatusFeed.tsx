"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ImagePlus,
  Loader2,
  MessageCircle,
  MoreVertical,
  Palette,
  RefreshCw,
  Share2,
  Trash2,
  X,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import ShareStatusModal from "./ShareStatusModal";
import {
  createImageStatus,
  createTextStatus,
  deleteStatus,
  getPublicStatuses,
  getStatusById,
  resolveStatusImageUrl,
} from "@/lib/api";
import type { AuthUser, Chat, StatusAuthor, StatusItem } from "@/types/chat";
import { cn } from "@/lib/utils";

const MAX_STATUS_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_TEXT_STATUS_LENGTH = 500;
const MAX_IMAGE_CAPTION_LENGTH = 700;
const PAGE_SIZE = 10;

const STATUS_CARD_CLASS =
  "rounded-2xl border border-border bg-card text-card-foreground ring-0";

const STATUS_STAGE_CLASS =
  "relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-border";

const STATUS_BG_COLORS = [
  { hex: "#273a48", label: "Callink Slate" },
  { hex: "#17232c", label: "Midnight" },
  { hex: "#bfd535", label: "Callink Lime" },
  { hex: "#0f766e", label: "Deep Teal" },
  { hex: "#4f46e5", label: "Indigo" },
  { hex: "#be185d", label: "Berry Rose" },
  { hex: "#b45309", label: "Warm Amber" },
  { hex: "#334155", label: "Graphite" },
] as const;

function getContrastTextColor(hex: string): string {
  const clean = hex.replace("#", "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.slice(0, 6);
  if (full.length !== 6) return "#ffffff";
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return "#ffffff";
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? "#17232c" : "#ffffff";
}

function TextStatusStage({
  text,
  backgroundColor,
}: {
  text: string;
  backgroundColor: string | null;
}) {
  const trimmed = text.trim();
  const len = trimmed.length;
  const textSizeClass =
    len <= 80
      ? "text-2xl font-semibold leading-[1.45] sm:text-[30px]"
      : len <= 220
        ? "text-xl font-medium leading-[1.5] sm:text-2xl"
        : "text-base font-normal leading-[1.6] sm:text-lg";

  const customStyle = backgroundColor
    ? {
        backgroundColor,
        color: getContrastTextColor(backgroundColor),
      }
    : undefined;

  return (
    <div
      className={cn(
        STATUS_STAGE_CLASS,
        "flex items-center justify-center p-6 text-center transition-colors duration-200 sm:p-10",
        !backgroundColor && "bg-muted/50 text-foreground"
      )}
      style={customStyle}
    >
      <div className="flex max-h-full w-full min-w-0 items-center justify-center overflow-x-hidden overflow-y-auto">
        <p
          className={cn(
            "my-auto w-full min-w-0 whitespace-normal break-normal [overflow-wrap:anywhere]",
            textSizeClass
          )}
        >
          {trimmed}
        </p>
      </div>
    </div>
  );
}

function formatFeedTime(iso: string): string {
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

function StatusPostSkeleton() {
  return (
    <div className="flex w-full gap-3 rounded-none border-y border-foreground/15 bg-card px-4 py-5 text-card-foreground [overflow-anchor:none]">
      <Skeleton className="size-10 shrink-0 rounded-full" />
      <div className="min-w-0 flex-1 space-y-2.5 pt-0.5">
        <div className="flex items-center gap-2">
          <Skeleton className="h-3.5 w-28 rounded-full" />
          <Skeleton className="h-3 w-20 rounded-full" />
        </div>
        <Skeleton className="aspect-[16/10] w-full rounded-xl" />
      </div>
    </div>
  );
}

const StatusPostRow = memo(function StatusPostRow({
  status,
  isMine,
  isDeleting,
  isOpeningChat,
  isHighlighted = false,
  onRequestDelete,
  onRequestShare,
  onOpenImage,
  onOpenChat,
}: {
  status: StatusItem;
  isMine: boolean;
  isDeleting: boolean;
  isOpeningChat: boolean;
  isHighlighted?: boolean;
  onRequestDelete: (statusId: string) => void;
  onRequestShare: (status: StatusItem) => void;
  onOpenImage: (url: string, alt: string) => void;
  onOpenChat?: (statusId: string, author: StatusAuthor) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const resolvedImageUrl =
    status.type === "image" && status.imageUrl
      ? resolveStatusImageUrl(status.imageUrl)
      : null;

  return (
    <article
      data-status-id={status.id}
      className={cn(
        "flex w-full flex-col gap-3 rounded-none border-y border-foreground/15 bg-card px-4 py-5 text-card-foreground transition-colors hover:bg-card/90 [contain:layout_style]",
        isHighlighted && "bg-primary/[0.06] ring-2 ring-inset ring-primary/70"
      )}
    >
      {/* Author Header Row */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar className="size-10 shrink-0 ring-1 ring-border">
            <AvatarImage
              src={status.author.avatarUrl ?? undefined}
              alt={status.author.name}
            />
            <AvatarFallback className="bg-primary/20 text-xs font-semibold text-foreground">
              {status.author.name.slice(0, 2).toUpperCase()}
            </AvatarFallback>
          </Avatar>

          <div className="min-w-0">
            <p className="truncate text-[15px] font-bold leading-tight text-foreground">
              {status.author.name}
            </p>
            <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
              <span className="truncate">@{status.author.username}</span>
              <span className="shrink-0 text-muted-foreground/60">·</span>
              <time
                dateTime={status.createdAt}
                title={new Date(status.createdAt).toLocaleString()}
                className="shrink-0"
              >
                {formatFeedTime(status.createdAt)}
              </time>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {!isMine &&
            (onOpenChat ? (
              <Button
                type="button"
                size="sm"
                disabled={isOpeningChat}
                onClick={() => onOpenChat(status.id, status.author)}
                aria-label={`Chat with ${status.author.name}`}
                className="h-8 cursor-pointer rounded-full bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-none hover:bg-primary/90 disabled:opacity-60"
              >
                {isOpeningChat ? (
                  <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                ) : (
                  <MessageCircle className="mr-1.5 size-3.5" />
                )}
                Chat
              </Button>
            ) : (
              <Link
                href={`/?chat=${encodeURIComponent(`@${status.author.username}`)}`}
                aria-label={`Chat with ${status.author.name}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
              >
                <MessageCircle className="size-3.5" />
                <span>Chat</span>
              </Link>
            ))}

          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={isDeleting}
                  aria-label="Status options"
                  title="More options"
                  className="size-8 shrink-0 cursor-pointer rounded-full text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                />
              }
            >
              {isDeleting ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <MoreVertical className="size-4" />
              )}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44 rounded-xl">
              {isMine ? (
                <DropdownMenuItem
                  onClick={() => onRequestDelete(status.id)}
                  disabled={isDeleting}
                  className="cursor-pointer gap-2 text-destructive focus:bg-destructive/10 focus:text-destructive"
                >
                  <Trash2 className="size-4" />
                  <span>Delete Status</span>
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem
                  onClick={() => onRequestShare(status)}
                  className="cursor-pointer gap-2"
                >
                  <Share2 className="size-4" />
                  <span>Share Status</span>
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Text Status — fixed display dimensions, centered wrapping typography */}
      {status.type === "text" && status.textContent && (
        <TextStatusStage
          text={status.textContent}
          backgroundColor={status.backgroundColor}
        />
      )}

      {/* Image Status — directly in timeline with rounded corners */}
      {status.type === "image" && (
        <div className="space-y-2.5">
          {status.textContent && (
            <p className="whitespace-pre-wrap break-words text-[15px] leading-[1.55] text-foreground">
              {status.textContent}
            </p>
          )}

          {resolvedImageUrl && !imgFailed ? (
            <button
              type="button"
              onClick={() =>
                onOpenImage(
                  resolvedImageUrl,
                  status.textContent || `${status.author.name}'s status`
                )
              }
              className={cn(
                "relative inline-block max-w-full cursor-zoom-in overflow-hidden rounded-2xl border border-border bg-muted/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                !imgLoaded && "min-h-44 min-w-64 animate-pulse"
              )}
              aria-label="View full image"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={resolvedImageUrl}
                alt={status.textContent || `${status.author.name}'s status`}
                loading="lazy"
                decoding="async"
                onLoad={() => setImgLoaded(true)}
                onError={() => setImgFailed(true)}
                className={cn(
                  "block max-h-[480px] w-auto max-w-full object-contain transition-opacity duration-200",
                  imgLoaded ? "opacity-100" : "opacity-0"
                )}
              />
            </button>
          ) : (
            <div className="flex h-36 max-w-sm items-center justify-center gap-2 rounded-2xl border border-border bg-muted/30 text-xs text-muted-foreground">
              <AlertCircle className="size-4" />
              <span>Unable to load image</span>
            </div>
          )}
        </div>
      )}
    </article>
  );
});

export default function StatusFeed({
  currentUser,
  chats = [],
  targetStatusId = null,
  onClearTargetStatus,
  onBack,
  onOpenChatWithUser,
  onShareStatus,
}: {
  currentUser: AuthUser;
  chats?: Chat[];
  targetStatusId?: string | null;
  onClearTargetStatus?: () => void;
  onBack?: () => void;
  onOpenChatWithUser?: (author: StatusAuthor) => Promise<void> | void;
  onShareStatus?: (
    status: StatusItem,
    conversationIds: string[]
  ) => Promise<void>;
}) {
  const [items, setItems] = useState<StatusItem[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [onlyMine, setOnlyMine] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [sharingStatus, setSharingStatus] = useState<StatusItem | null>(null);
  const [openingChatForId, setOpeningChatForId] = useState<string | null>(null);
  const [highlightedStatusId, setHighlightedStatusId] = useState<string | null>(
    null
  );
  const [unavailableStatusNotice, setUnavailableStatusNotice] = useState(false);
  const fetchedTargetRef = useRef<string | null>(null);

  // Composer state
  const [textContent, setTextContent] = useState("");
  const [selectedBgColor, setSelectedBgColor] = useState<string | null>(null);
  const [colorMenuOpen, setColorMenuOpen] = useState(false);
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
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const loadingMoreRef = useRef(false);

  const hasMore = page < totalPages;
  const hasTypedText = textContent.trim().length > 0;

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
    const root = scrollContainerRef.current;
    if (!node || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void loadMore();
        }
      },
      { root, rootMargin: "450px 0px" }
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

  useEffect(() => {
    if (!targetStatusId) {
      fetchedTargetRef.current = null;
      return;
    }
    if (onlyMine) {
      setOnlyMine(false);
      return;
    }
    if (isLoading) return;

    const existing = items.find((s) => s.id === targetStatusId);
    if (existing) {
      setUnavailableStatusNotice(false);
      setHighlightedStatusId(targetStatusId);
      requestAnimationFrame(() => {
        const el = scrollContainerRef.current?.querySelector(
          `[data-status-id="${targetStatusId}"]`
        );
        if (el instanceof HTMLElement) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      });
      onClearTargetStatus?.();
      const timer = setTimeout(() => {
        setHighlightedStatusId((prev) =>
          prev === targetStatusId ? null : prev
        );
      }, 2600);
      return () => clearTimeout(timer);
    }

    if (fetchedTargetRef.current === targetStatusId) return;
    fetchedTargetRef.current = targetStatusId;

    let cancelled = false;
    void getStatusById(targetStatusId)
      .then((found) => {
        if (cancelled) return;
        setUnavailableStatusNotice(false);
        setItems((prev) => [found, ...prev.filter((s) => s.id !== found.id)]);
      })
      .catch(() => {
        if (cancelled) return;
        setUnavailableStatusNotice(true);
        onClearTargetStatus?.();
      });

    return () => {
      cancelled = true;
    };
  }, [targetStatusId, onlyMine, isLoading, items, onClearTargetStatus]);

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
    setSelectedBgColor(null);
    setColorMenuOpen(false);
    setComposerError(null);
    setImageFile(file);
    setImagePreviewUrl(URL.createObjectURL(file));
  };

  const handleTextChange = (val: string) => {
    const next =
      !imageFile && val.length > MAX_TEXT_STATUS_LENGTH
        ? val.slice(0, MAX_TEXT_STATUS_LENGTH)
        : val;
    setTextContent(next);
    if (!next.trim()) {
      setSelectedBgColor(null);
      setColorMenuOpen(false);
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (posting) return;
    const trimmed = textContent.trim();
    if (!trimmed && !imageFile) {
      setComposerError("Write something or add a photo to publish.");
      return;
    }
    if (!imageFile && textContent.length > MAX_TEXT_STATUS_LENGTH) {
      setComposerError("Text Status cannot exceed 500 characters.");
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
        created = await createTextStatus({
          textContent: trimmed,
          backgroundColor: selectedBgColor ?? undefined,
        });
      }

      setItems((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
      setTextContent("");
      setSelectedBgColor(null);
      setColorMenuOpen(false);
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

  const handleDelete = useCallback(
    async (statusId: string) => {
      if (deletingId) return;
      setDeletingId(statusId);
      try {
        await deleteStatus(statusId);
        setItems((prev) => prev.filter((s) => s.id !== statusId));
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Unable to delete status"
        );
      } finally {
        setDeletingId(null);
      }
    },
    [deletingId]
  );

  const handleOpenChat = useCallback(
    async (statusId: string, author: StatusAuthor) => {
      if (!onOpenChatWithUser || openingChatForId) return;
      setOpeningChatForId(statusId);
      try {
        await onOpenChatWithUser(author);
      } finally {
        setOpeningChatForId(null);
      }
    },
    [onOpenChatWithUser, openingChatForId]
  );

  const handleOpenImage = useCallback((url: string, alt: string) => {
    setLightbox({ url, alt });
  }, []);

  const isImageMode = Boolean(imageFile);
  const exceedsTextLimit =
    !isImageMode && textContent.length > MAX_TEXT_STATUS_LENGTH;
  const canPost =
    Boolean(hasTypedText || imageFile) && !exceedsTextLimit && !posting;

  return (
    <div
      ref={scrollContainerRef}
      className="custom-scrollbar h-full min-h-0 w-full overflow-y-auto overscroll-contain bg-transparent text-foreground [overflow-anchor:auto]"
    >
      {/* Full-Height Feed Column with Left & Right Borders */}
      <div
        className="mx-auto min-h-full w-full max-w-[680px]"
        style={{
          borderLeft:
            "1px solid color-mix(in srgb, var(--foreground) 18%, transparent)",
          borderRight:
            "1px solid color-mix(in srgb, var(--foreground) 18%, transparent)",
        }}
      >
        {/* Sticky Header & Composer Section */}
        <div className="sticky top-0 z-20">
          {/* X-style Minimalist Tab Navigation Header */}
          <div className="flex items-stretch border-b border-foreground/15 bg-card">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Back to chats"
                className="flex w-11 shrink-0 cursor-pointer items-center justify-center text-muted-foreground transition-colors hover:bg-foreground/[0.04] hover:text-foreground md:hidden"
              >
                <ArrowLeft className="size-4" />
              </button>
            )}

            <div
              role="tablist"
              aria-label="Status feed filter"
              className="grid flex-1 grid-cols-2"
            >
              <button
                type="button"
                role="tab"
                aria-selected={!onlyMine}
                onClick={() => setOnlyMine(false)}
                className={cn(
                  "relative flex h-12 cursor-pointer items-center justify-center text-sm transition-colors duration-150 hover:bg-foreground/[0.04]",
                  !onlyMine
                    ? "font-bold text-foreground"
                    : "font-medium text-muted-foreground hover:text-foreground"
                )}
              >
                <span>Discover</span>
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute bottom-0 left-1/2 h-[3px] -translate-x-1/2 rounded-full bg-[#1d9bf0] transition-all duration-200",
                    !onlyMine ? "w-14 opacity-100" : "w-0 opacity-0"
                  )}
                />
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={onlyMine}
                onClick={() => setOnlyMine(true)}
                className={cn(
                  "relative flex h-12 cursor-pointer items-center justify-center text-sm transition-colors duration-150 hover:bg-foreground/[0.04]",
                  onlyMine
                    ? "font-bold text-foreground"
                    : "font-medium text-muted-foreground hover:text-foreground"
                )}
              >
                <span>My Status</span>
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute bottom-0 left-1/2 h-[3px] -translate-x-1/2 rounded-full bg-[#1d9bf0] transition-all duration-200",
                    onlyMine ? "w-16 opacity-100" : "w-0 opacity-0"
                  )}
                />
              </button>
            </div>

            <button
              type="button"
              onClick={() => void loadInitial()}
              aria-label="Refresh statuses"
              title="Refresh"
              className="flex w-11 shrink-0 cursor-pointer items-center justify-center text-muted-foreground transition-colors hover:bg-foreground/[0.04] hover:text-foreground"
            >
              <RefreshCw
                className={cn("size-4", isLoading && "animate-spin")}
              />
            </button>
          </div>

          {/* Continuous Status Composer */}
          <Card className="rounded-none border-0 border-b border-foreground/15 bg-card shadow-none ring-0">
            <CardContent>
              <form onSubmit={handlePublish} className="space-y-3">
                <div className="flex items-start gap-3">
                  <Avatar className="mt-0.5 size-10 shrink-0 ring-1 ring-border">
                    <AvatarImage
                      src={currentUser.avatarUrl ?? undefined}
                      alt={currentUser.name}
                    />
                    <AvatarFallback className="bg-primary/20 text-xs font-semibold text-foreground">
                      {currentUser.name.slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>

                  <Textarea
                    value={textContent}
                    onChange={(e) => handleTextChange(e.target.value)}
                    maxLength={
                      isImageMode
                        ? MAX_IMAGE_CAPTION_LENGTH
                        : MAX_TEXT_STATUS_LENGTH
                    }
                    rows={2}
                    placeholder="What's on your mind?"
                    className="min-h-12 flex-1 resize-none border-none bg-transparent px-1 py-1.5 text-[15px] leading-relaxed shadow-none focus-visible:ring-0 dark:bg-transparent"
                  />
                </div>

                {/* Live Preview: Shown for Image Status OR when a Background Color is selected for Text Status */}
                {imagePreviewUrl ? (
                  <div className={cn(STATUS_STAGE_CLASS, "bg-muted/40")}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={imagePreviewUrl}
                      alt="Selected status preview"
                      className="h-full w-full object-contain"
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      size="icon-sm"
                      onClick={clearSelectedImage}
                      aria-label="Remove image"
                      className="absolute right-2.5 top-2.5 size-8 cursor-pointer rounded-full bg-black/65 text-white hover:bg-black/85"
                    >
                      <X className="size-4" />
                    </Button>
                  </div>
                ) : (
                  hasTypedText &&
                  selectedBgColor && (
                    <TextStatusStage
                      text={textContent}
                      backgroundColor={selectedBgColor}
                    />
                  )
                )}

                {posting && uploadProgress > 0 && (
                  <div className="h-1 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary transition-all duration-150"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                )}

                {composerError && (
                  <p className="text-xs font-medium text-destructive">
                    {composerError}
                  </p>
                )}

                <Separator />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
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
                      size="sm"
                      disabled={posting}
                      onClick={() => fileInputRef.current?.click()}
                      className="h-9 cursor-pointer rounded-lg px-3 text-xs font-medium text-foreground hover:bg-muted"
                    >
                      <ImagePlus className="mr-1.5 size-4 text-primary" />
                      Photo
                    </Button>

                    {/* Background color option appears only after user enters text (and not uploading an image) */}
                    {hasTypedText && !imageFile && (
                      <DropdownMenu
                        open={colorMenuOpen}
                        onOpenChange={setColorMenuOpen}
                      >
                        <DropdownMenuTrigger
                          render={
                            <Button
                              type="button"
                              variant={selectedBgColor ? "secondary" : "ghost"}
                              size="sm"
                              disabled={posting}
                              className="h-9 cursor-pointer rounded-lg px-3 text-xs font-medium"
                            />
                          }
                        >
                          <Palette className="mr-1.5 size-4 text-primary" />
                          <span>Background color</span>
                          {selectedBgColor && (
                            <span
                              aria-hidden="true"
                              className="ml-2 inline-block size-3.5 rounded-full ring-1 ring-border"
                              style={{ backgroundColor: selectedBgColor }}
                            />
                          )}
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                          align="start"
                          sideOffset={6}
                          className="w-60 p-3"
                        >
                          <div className="mb-2 flex items-center justify-between">
                            <span className="text-xs font-semibold text-foreground">
                              Choose background
                            </span>
                            {selectedBgColor && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedBgColor(null);
                                  setColorMenuOpen(false);
                                }}
                                className="cursor-pointer text-[11px] font-medium text-muted-foreground hover:text-foreground"
                              >
                                Reset
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-4 gap-2">
                            {STATUS_BG_COLORS.map((swatch) => {
                              const active = selectedBgColor === swatch.hex;
                              return (
                                <button
                                  key={swatch.hex}
                                  type="button"
                                  aria-label={swatch.label}
                                  title={swatch.label}
                                  onClick={() => {
                                    setSelectedBgColor(swatch.hex);
                                    setColorMenuOpen(false);
                                  }}
                                  className={cn(
                                    "h-9 w-full cursor-pointer rounded-lg transition-transform hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                    active
                                      ? "ring-2 ring-foreground ring-offset-2 ring-offset-popover"
                                      : "ring-1 ring-border/70"
                                  )}
                                  style={{ backgroundColor: swatch.hex }}
                                />
                              );
                            })}
                          </div>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5">
                    {!isImageMode ? (
                      <span
                        className={cn(
                          "text-xs tabular-nums",
                          exceedsTextLimit
                            ? "font-medium text-destructive"
                            : textContent.length >= 450
                              ? "text-amber-500"
                              : "text-muted-foreground"
                        )}
                      >
                        {textContent.length} / {MAX_TEXT_STATUS_LENGTH}
                      </span>
                    ) : (
                      textContent.length > 0 && (
                        <span
                          className={cn(
                            "text-xs tabular-nums",
                            textContent.length > 650
                              ? "text-amber-500"
                              : "text-muted-foreground"
                          )}
                        >
                          {textContent.length} / {MAX_IMAGE_CAPTION_LENGTH}
                        </span>
                      )
                    )}
                    <Button
                      type="submit"
                      disabled={!canPost}
                      size="sm"
                      className="h-9 cursor-pointer rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-45"
                    >
                      {posting ? (
                        <>
                          <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                          Publishing...
                        </>
                      ) : (
                        "Publish"
                      )}
                    </Button>
                  </div>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>

        {/* Status Post List (normal flow, spaced vertically, full width) */}
        <div className="pt-3 pb-6">
          {unavailableStatusNotice && (
            <div className="mb-3 flex items-center justify-between gap-3 border-y border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              <div className="flex items-center gap-2">
                <AlertCircle className="size-4 shrink-0" />
                <span>
                  Status unavailable — this post may have been deleted or
                  expired.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setUnavailableStatusNotice(false)}
                aria-label="Dismiss notice"
                className="cursor-pointer rounded-full p-1 hover:bg-destructive/15"
              >
                <X className="size-3.5" />
              </button>
            </div>
          )}
          {isLoading ? (
            <div className="space-y-3">
              <StatusPostSkeleton />
              <StatusPostSkeleton />
              <StatusPostSkeleton />
            </div>
          ) : error ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-none border-y border-foreground/15 bg-card px-4 py-12 text-center text-card-foreground">
              <AlertCircle className="size-6 text-destructive" />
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
            <div className="flex flex-col items-center justify-center gap-2 rounded-none border-y border-foreground/15 bg-card px-4 py-14 text-center text-card-foreground">
              <p className="text-base font-semibold text-foreground">
                {onlyMine ? "No Status posts from you yet" : "No Status posts yet"}
              </p>
              <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
                Share a thought or photo above. Public Status posts stay
                visible for 24 hours.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((status) => (
                <StatusPostRow
                  key={status.id}
                  status={status}
                  isMine={status.userId === currentUser.id}
                  isDeleting={deletingId === status.id}
                  isOpeningChat={openingChatForId === status.id}
                  isHighlighted={highlightedStatusId === status.id}
                  onRequestDelete={setConfirmDeleteId}
                  onRequestShare={setSharingStatus}
                  onOpenImage={handleOpenImage}
                  onOpenChat={onOpenChatWithUser ? handleOpenChat : undefined}
                />
              ))}

              {isLoadingMore && (
                <div className="[overflow-anchor:none]">
                  <StatusPostSkeleton />
                </div>
              )}

              <div ref={sentinelRef} className="h-4 [overflow-anchor:none]" />
            </div>
          )}
        </div>
      </div>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={Boolean(confirmDeleteId)}
        onOpenChange={(open) => {
          if (!open && !deletingId) setConfirmDeleteId(null);
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete Status?</DialogTitle>
            <DialogDescription>
              This will permanently remove your Status post. This action cannot
              be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={Boolean(deletingId)}
              onClick={() => setConfirmDeleteId(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={!confirmDeleteId || Boolean(deletingId)}
              onClick={() => {
                if (!confirmDeleteId) return;
                const targetId = confirmDeleteId;
                void handleDelete(targetId).finally(() => {
                  setConfirmDeleteId(null);
                });
              }}
            >
              {deletingId ? (
                <Loader2 className="mr-1.5 size-4 animate-spin" />
              ) : (
                <Trash2 className="mr-1.5 size-4" />
              )}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Share Status Dialog */}
      {onShareStatus && (
        <ShareStatusModal
          open={Boolean(sharingStatus)}
          onOpenChange={(open) => {
            if (!open) setSharingStatus(null);
          }}
          status={sharingStatus}
          chats={chats}
          onShare={onShareStatus}
        />
      )}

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
                className="max-h-[82vh] w-auto rounded-xl object-contain"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
