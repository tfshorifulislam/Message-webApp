"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ImagePlus,
  Loader2,
  MessageCircle,
  Palette,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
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

const STATUS_STAGE_CLASS =
  "relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-border/60";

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
      ? "text-xl font-semibold leading-snug sm:text-2xl"
      : len <= 220
        ? "text-base font-medium leading-relaxed sm:text-lg"
        : "text-sm font-normal leading-relaxed sm:text-[15px]";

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
        !backgroundColor && "bg-muted/60 text-foreground"
      )}
      style={customStyle}
    >
      <div className="flex max-h-full w-full items-center justify-center overflow-y-auto">
        <p
          className={cn(
            "my-auto max-w-[42ch] whitespace-pre-wrap break-words",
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
    <Card className="[overflow-anchor:none]">
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Skeleton className="size-10 rounded-full" />
            <div className="space-y-1.5">
              <Skeleton className="h-3.5 w-32 rounded-full" />
              <Skeleton className="h-3 w-24 rounded-full" />
            </div>
          </div>
          <Skeleton className="h-8 w-16 rounded-full" />
        </div>
        <Skeleton className="aspect-[16/10] w-full rounded-xl" />
      </CardContent>
    </Card>
  );
}

const StatusPostRow = memo(function StatusPostRow({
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
  onOpenChat?: (statusId: string, author: StatusAuthor) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const resolvedImageUrl =
    status.type === "image" && status.imageUrl
      ? resolveStatusImageUrl(status.imageUrl)
      : null;

  return (
    <Card className="[contain:layout_style]">
      <CardContent className="space-y-3.5">
        {/* Facebook-style Post Header */}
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
              <p className="truncate text-sm font-semibold text-foreground">
                {status.author.name}
              </p>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span className="truncate">@{status.author.username}</span>
                <span>·</span>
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
                  variant="outline"
                  size="sm"
                  disabled={isOpeningChat}
                  onClick={() => onOpenChat(status.id, status.author)}
                  aria-label={`Chat with ${status.author.name}`}
                  className="h-8 cursor-pointer rounded-full px-3 text-xs font-medium"
                >
                  {isOpeningChat ? (
                    <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                  ) : (
                    <MessageCircle className="mr-1.5 size-3.5 text-primary" />
                  )}
                  Chat
                </Button>
              ) : (
                <Link
                  href={`/?chat=${encodeURIComponent(`@${status.author.username}`)}`}
                  aria-label={`Chat with ${status.author.name}`}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                >
                  <MessageCircle className="size-3.5 text-primary" />
                  <span>Chat</span>
                </Link>
              ))}

            {isMine && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={isDeleting}
                onClick={() => onDelete(status.id)}
                aria-label="Delete status"
                title="Delete status"
                className="size-8 cursor-pointer rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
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

        <Separator className="opacity-60" />

        {/* Unified Fixed-Aspect Status Display */}
        {status.type === "text" && status.textContent && (
          <TextStatusStage
            text={status.textContent}
            backgroundColor={status.backgroundColor}
          />
        )}

        {status.type === "image" && (
          <div className="space-y-2.5">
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
                  STATUS_STAGE_CLASS,
                  "block cursor-zoom-in bg-muted/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  !imgLoaded && "animate-pulse"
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
                    "h-full w-full object-contain transition-opacity duration-200",
                    imgLoaded ? "opacity-100" : "opacity-0"
                  )}
                />
              </button>
            ) : (
              <div
                className={cn(
                  STATUS_STAGE_CLASS,
                  "flex items-center justify-center gap-2 bg-muted/40 text-xs text-muted-foreground"
                )}
              >
                <AlertCircle className="size-4" />
                <span>Unable to load image</span>
              </div>
            )}

            {status.textContent && (
              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
                {status.textContent}
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
});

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
    setTextContent(val);
    if (!val.trim()) {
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

  const canPost = Boolean(hasTypedText || imageFile) && !posting;

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-background/70 text-foreground backdrop-blur-xs">
      {/* Top Feed Header */}
      <header className="shrink-0 border-b border-border bg-card/90 px-4 py-3 backdrop-blur-md sm:px-6">
        <div className="mx-auto flex w-full max-w-[680px] items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {onBack && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={onBack}
                aria-label="Back to chats"
                className="-ml-1.5 size-8 cursor-pointer rounded-full text-muted-foreground hover:text-foreground md:hidden"
              >
                <ArrowLeft className="size-4" />
              </Button>
            )}
            <h1 className="text-lg font-bold tracking-tight text-foreground">
              Status
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <div
              role="tablist"
              aria-label="Status feed filter"
              className="inline-flex items-center rounded-full bg-muted p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={!onlyMine}
                onClick={() => setOnlyMine(false)}
                className={cn(
                  "cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition-colors",
                  !onlyMine
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                All
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={onlyMine}
                onClick={() => setOnlyMine(true)}
                className={cn(
                  "cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition-colors",
                  onlyMine
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                My Status
              </button>
            </div>

            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => void loadInitial()}
              aria-label="Refresh statuses"
              title="Refresh"
              className="size-8 cursor-pointer rounded-full text-muted-foreground hover:text-foreground"
            >
              <RefreshCw
                className={cn("size-4", isLoading && "animate-spin")}
              />
            </Button>
          </div>
        </div>
      </header>

      {/* Scrollable Facebook-style News Feed */}
      <div
        ref={scrollContainerRef}
        className="custom-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain [overflow-anchor:auto]"
      >
        <div className="mx-auto w-full max-w-[680px] space-y-4 px-3 py-4 sm:px-4 sm:py-6">
          {/* Facebook-style Status Composer Card */}
          <Card>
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
                    maxLength={700}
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
                    {textContent.length > 0 && (
                      <span
                        className={cn(
                          "text-xs tabular-nums",
                          textContent.length > 650
                            ? "text-amber-500"
                            : "text-muted-foreground"
                        )}
                      >
                        {textContent.length}/700
                      </span>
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

          {/* Feed States */}
          {isLoading ? (
            <div className="space-y-4">
              <StatusPostSkeleton />
              <StatusPostSkeleton />
            </div>
          ) : error ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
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
              </CardContent>
            </Card>
          ) : items.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center gap-2 py-14 text-center">
                <p className="text-base font-semibold text-foreground">
                  {onlyMine ? "No Status posts from you yet" : "No Status posts yet"}
                </p>
                <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
                  Share a thought or photo above. Public Status posts stay
                  visible for 24 hours.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {items.map((status) => (
                <StatusPostRow
                  key={status.id}
                  status={status}
                  isMine={status.userId === currentUser.id}
                  isDeleting={deletingId === status.id}
                  isOpeningChat={openingChatForId === status.id}
                  onDelete={handleDelete}
                  onOpenImage={handleOpenImage}
                  onOpenChat={onOpenChatWithUser ? handleOpenChat : undefined}
                />
              ))}

              {isLoadingMore && (
                <div className="space-y-4 [overflow-anchor:none]">
                  <StatusPostSkeleton />
                </div>
              )}

              <div ref={sentinelRef} className="h-4 [overflow-anchor:none]" />

              {!hasMore && items.length > 0 && (
                <p className="py-4 text-center text-xs text-muted-foreground">
                  You&apos;re all caught up
                </p>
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
                className="max-h-[82vh] w-auto rounded-xl object-contain"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
