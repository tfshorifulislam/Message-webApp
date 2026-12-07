"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Heart,
  ImagePlus,
  Loader2,
  MessageCircle,
  MoreVertical,
  Music2,
  Palette,
  Plus,
  RefreshCw,
  Share2,
  Trash2,
  Video,
  Volume2,
  VolumeX,
  X,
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import MusicPickerDialog from "./MusicPickerDialog";
import ShareStatusModal from "./ShareStatusModal";
import {
  createImageStatus,
  createTextStatus,
  deleteStatus,
  getPublicStatuses,
  getStatusById,
  getVideoStatusQuota,
  resolveStatusImageUrl,
  toggleStatusReaction,
} from "@/lib/api";
import { useVideoStatusUpload } from "@/components/providers/VideoStatusUploadProvider";
import { onStatusReactionUpdated } from "@/lib/socket";
import {
  MAX_OPTIMIZED_VIDEO_BYTES,
  MAX_RAW_CLIENT_VIDEO_BYTES,
  planAdaptiveVideoBitrate,
} from "@/lib/videoCompression";
import type {
  AuthUser,
  Chat,
  StatusAuthor,
  StatusItem,
  StatusMusicSelection,
  VideoStatusQuota,
} from "@/types/chat";
import { cn } from "@/lib/utils";

const MAX_STATUS_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_STATUS_VIDEO_DURATION_SECONDS = 30;
const ALLOWED_VIDEO_MIMES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-m4v",
  "video/3gpp",
]);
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

const REEL_CARD_CLASS =
  "relative aspect-[9/16] w-[min(100cqw,calc(100cqh*9/16))] h-[min(100cqh,calc(100cqw*16/9))] overflow-hidden rounded-2xl border border-border/70 bg-black text-white shadow-[0_10px_36px_rgba(0,0,0,0.22)] dark:shadow-[0_12px_40px_rgba(0,0,0,0.55)]";

function TextStatusStage({
  text,
  backgroundColor,
  className,
}: {
  text: string;
  backgroundColor: string | null;
  className?: string;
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
        !backgroundColor && "bg-muted/50 text-foreground",
        className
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
    <div className="flex h-full min-h-full w-full shrink-0 snap-start snap-always items-center justify-center px-3 py-3 sm:px-6 sm:py-5 [container-type:size] [overflow-anchor:none]">
      <div
        className={cn(
          REEL_CARD_CLASS,
          "flex flex-col justify-end bg-card/80 p-4 text-foreground"
        )}
      >
        <Skeleton className="absolute inset-0 rounded-none opacity-40" />
        <div className="relative z-10 flex items-center gap-3">
          <Skeleton className="size-10 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-32 rounded-full" />
            <Skeleton className="h-3 w-24 rounded-full" />
          </div>
        </div>
      </div>
    </div>
  );
}

const StatusPostRow = memo(function StatusPostRow({
  status,
  isMine,
  isDeleting,
  isOpeningChat,
  isActive = false,
  isHighlighted = false,
  isMusicMuted = false,
  onToggleMusicMute,
  onRequestDelete,
  onRequestShare,
  onToggleReaction,
  onOpenChat,
}: {
  status: StatusItem;
  isMine: boolean;
  isDeleting: boolean;
  isOpeningChat: boolean;
  isActive?: boolean;
  isHighlighted?: boolean;
  isMusicMuted?: boolean;
  onToggleMusicMute?: () => void;
  onRequestDelete: (statusId: string) => void;
  onRequestShare: (status: StatusItem) => void;
  onToggleReaction: (statusId: string) => void;
  onOpenChat?: (statusId: string, author: StatusAuthor) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [videoLoaded, setVideoLoaded] = useState(false);
  const [heartBurst, setHeartBurst] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const resolvedImageUrl =
    status.type === "image" && status.imageUrl
      ? resolveStatusImageUrl(status.imageUrl)
      : null;
  const reactionCount = status.reactionCount ?? 0;
  const reactedByMe = Boolean(status.reactedByMe);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || status.type !== "video") return;
    video.muted = isMusicMuted;
    if (isActive) {
      void video.play().catch(() => {});
    } else {
      video.pause();
      if (video.currentTime > 0) {
        video.currentTime = 0;
      }
    }
  }, [isActive, isMusicMuted, status.type]);

  const handleHeartClick = () => {
    if (!reactedByMe) {
      setHeartBurst(true);
      setTimeout(() => setHeartBurst(false), 260);
    }
    onToggleReaction(status.id);
  };

  return (
    <div
      data-status-id={status.id}
      className="flex h-full min-h-full w-full shrink-0 snap-start snap-always items-center justify-center px-3 py-3 sm:px-6 sm:py-5 [container-type:size]"
    >
      <article
        className={cn(
          REEL_CARD_CLASS,
          "transition-all [contain:layout_style]",
          isHighlighted && "ring-2 ring-primary/90"
        )}
      >
        {/* Full-Area Text Status — centered vertically and horizontally */}
        {status.type === "text" && status.textContent && (
          <div className="absolute inset-0">
            <TextStatusStage
              text={status.textContent}
              backgroundColor={status.backgroundColor}
              className="h-full w-full rounded-none border-0 pb-24"
            />
          </div>
        )}

        {/* Full-Area Image Status — no distortion */}
        {status.type === "image" && (
          <div className="absolute inset-0 flex items-center justify-center bg-black">
            {resolvedImageUrl && !imgFailed ? (
              <div
                className={cn(
                  "relative flex h-full w-full items-center justify-center",
                  !imgLoaded && "animate-pulse bg-white/5"
                )}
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
              </div>
            ) : (
              <div className="flex h-full w-full items-center justify-center gap-2 text-xs text-white/70">
                <AlertCircle className="size-4" />
                <span>Unable to load image</span>
              </div>
            )}
          </div>
        )}

        {/* Full-Area Video Status — original resolution & smooth playback */}
        {status.type === "video" && (
          <div className="absolute inset-0 flex items-center justify-center bg-black">
            {status.videoUrl && !videoFailed ? (
              <div className="relative flex h-full w-full items-center justify-center">
                {!videoLoaded && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/50">
                    <Loader2 className="size-7 animate-spin text-white/80" />
                  </div>
                )}
                <video
                  ref={videoRef}
                  src={status.videoUrl}
                  playsInline
                  loop
                  muted={isMusicMuted}
                  preload="metadata"
                  onLoadedData={() => setVideoLoaded(true)}
                  onError={() => setVideoFailed(true)}
                  className={cn(
                    "h-full w-full object-contain transition-opacity duration-200",
                    videoLoaded ? "opacity-100" : "opacity-0"
                  )}
                />
              </div>
            ) : (
              <div className="flex h-full w-full items-center justify-center gap-2 text-xs text-white/70">
                <AlertCircle className="size-4" />
                <span>Unable to load video</span>
              </div>
            )}
          </div>
        )}

        {/* Mute/Unmute Control when Status has Music or Video */}
        {(status.music || status.type === "video") && onToggleMusicMute && (
          <button
            type="button"
            onClick={onToggleMusicMute}
            aria-label={isMusicMuted ? "Unmute status audio" : "Mute status audio"}
            title={isMusicMuted ? "Unmute" : "Mute"}
            className="absolute right-3 top-3 z-10 flex size-9 cursor-pointer items-center justify-center rounded-full bg-black/45 text-white ring-1 ring-white/15 backdrop-blur-md transition-all hover:scale-105 hover:bg-black/65 active:scale-95"
          >
            {isMusicMuted ? (
              <VolumeX className="size-4" />
            ) : (
              <Volume2 className="size-4" />
            )}
          </button>
        )}

        {/* TikTok-style Right-Side Vertical Action Rail */}
        <div className="pointer-events-auto absolute right-3 bottom-16 z-10 flex flex-col items-center gap-3.5">
          {/* 1. Like */}
          <div className="flex flex-col items-center gap-1">
            <button
              type="button"
              onClick={handleHeartClick}
              aria-label={reactedByMe ? "Unlike status" : "Love status"}
              aria-pressed={reactedByMe}
              title={reactedByMe ? "Unlike" : "Love"}
              className="flex size-11 cursor-pointer items-center justify-center rounded-full bg-black/45 text-white ring-1 ring-white/15 backdrop-blur-md transition-all hover:scale-105 hover:bg-black/65 active:scale-95"
            >
              <Heart
                className={cn(
                  "size-5 transition-transform duration-200",
                  heartBurst && "scale-125",
                  reactedByMe ? "fill-rose-500 text-rose-500" : "text-white"
                )}
              />
            </button>
            <span className="text-[11px] font-semibold tabular-nums text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
              {reactionCount}
            </span>
          </div>

          {/* 2. Chat */}
          {!isMine &&
            (onOpenChat ? (
              <button
                type="button"
                disabled={isOpeningChat}
                onClick={() => onOpenChat(status.id, status.author)}
                aria-label={`Chat with ${status.author.name}`}
                title={`Chat with ${status.author.name}`}
                className="flex size-11 cursor-pointer items-center justify-center rounded-full bg-black/45 text-white ring-1 ring-white/15 backdrop-blur-md transition-all hover:scale-105 hover:bg-black/65 active:scale-95 disabled:opacity-60"
              >
                {isOpeningChat ? (
                  <Loader2 className="size-5 animate-spin" />
                ) : (
                  <MessageCircle className="size-5" />
                )}
              </button>
            ) : (
              <Link
                href={`/?chat=${encodeURIComponent(`@${status.author.username}`)}`}
                aria-label={`Chat with ${status.author.name}`}
                title={`Chat with ${status.author.name}`}
                className="flex size-11 items-center justify-center rounded-full bg-black/45 text-white ring-1 ring-white/15 backdrop-blur-md transition-all hover:scale-105 hover:bg-black/65 active:scale-95"
              >
                <MessageCircle className="size-5" />
              </Link>
            ))}

          {/* 3. Share */}
          <button
            type="button"
            onClick={() => onRequestShare(status)}
            aria-label="Share status"
            title="Share Status"
            className="flex size-11 cursor-pointer items-center justify-center rounded-full bg-black/45 text-white ring-1 ring-white/15 backdrop-blur-md transition-all hover:scale-105 hover:bg-black/65 active:scale-95"
          >
            <Share2 className="size-5" />
          </button>
        </div>

        {/* Facebook Reels Bottom Gradient Overlay & Author Info + Three-Dot Menu */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/85 via-black/50 to-transparent px-4 pt-16 pb-4 text-white">
          {(status.type === "image" || status.type === "video") &&
            status.textContent && (
              <p className="pointer-events-auto mb-2.5 max-h-24 overflow-y-auto pr-14 whitespace-pre-wrap break-words text-[14px] leading-snug text-white/95 drop-shadow-xs">
                {status.textContent}
              </p>
            )}

          {status.music && (
            <div className="pointer-events-auto mb-2.5 inline-flex max-w-[calc(100%-3.5rem)] items-center gap-1.5 rounded-full bg-black/45 px-2.5 py-1 text-xs font-medium text-white/95 ring-1 ring-white/15 backdrop-blur-md">
              <Music2 className="size-3.5 shrink-0 text-primary" />
              <span className="truncate">
                {status.music.track.title} · {status.music.track.artist}
              </span>
            </div>
          )}

          <div className="pointer-events-auto flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <Avatar className="size-10 shrink-0 ring-2 ring-white/25">
                <AvatarImage
                  src={status.author.avatarUrl ?? undefined}
                  alt={status.author.name}
                />
                <AvatarFallback className="bg-primary/80 text-xs font-semibold text-primary-foreground">
                  {status.author.name.slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>

              <div className="min-w-0">
                <p className="truncate text-[15px] font-semibold leading-tight text-white drop-shadow-xs">
                  {status.author.name}
                </p>
                <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-white/80">
                  <span className="truncate">@{status.author.username}</span>
                  <span className="shrink-0 text-white/55">·</span>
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

            <div className="flex shrink-0 items-center">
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
                      className="size-8 shrink-0 cursor-pointer rounded-full text-white/90 hover:bg-white/15 hover:text-white"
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
                  <DropdownMenuItem
                    onClick={() => onRequestShare(status)}
                    className="cursor-pointer gap-2"
                  >
                    <Share2 className="size-4" />
                    <span>Share Status</span>
                  </DropdownMenuItem>
                  {isMine && (
                    <DropdownMenuItem
                      onClick={() => onRequestDelete(status.id)}
                      disabled={isDeleting}
                      className="cursor-pointer gap-2 text-destructive focus:bg-destructive/10 focus:text-destructive"
                    >
                      <Trash2 className="size-4" />
                      <span>Delete Status</span>
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </div>
      </article>
    </div>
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
  const [composerOpen, setComposerOpen] = useState(false);
  const [musicPickerOpen, setMusicPickerOpen] = useState(false);
  const [selectedMusic, setSelectedMusic] =
    useState<StatusMusicSelection | null>(null);
  const [isMusicMuted, setIsMusicMuted] = useState(false);
  const [textContent, setTextContent] = useState("");
  const [selectedBgColor, setSelectedBgColor] = useState<string | null>(null);
  const [colorMenuOpen, setColorMenuOpen] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [videoMeta, setVideoMeta] = useState<{
    durationSeconds: number;
    width: number;
    height: number;
  } | null>(null);
  const [videoQuota, setVideoQuota] = useState<VideoStatusQuota | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStage, setUploadStage] = useState("");
  const [posting, setPosting] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const {
    isBusy: isVideoUploadBusy,
    lastCompleted: lastCompletedVideoUpload,
    startVideoUpload,
  } = useVideoStatusUpload();
  const handledVideoJobsRef = useRef<Set<string>>(new Set());

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoFileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const loadingMoreRef = useRef(false);
  const feedRequestSeqRef = useRef(0);

  const hasMore = page < totalPages;
  const hasTypedText = textContent.trim().length > 0;

  const filterForActiveTab = useCallback(
    (list: StatusItem[]) => {
      const seen = new Set<string>();
      return list.filter((s) => {
        if (seen.has(s.id)) return false;
        seen.add(s.id);
        return onlyMine
          ? s.userId === currentUser.id
          : s.userId !== currentUser.id;
      });
    },
    [currentUser.id, onlyMine]
  );

  const loadInitial = useCallback(async () => {
    const reqSeq = ++feedRequestSeqRef.current;
    loadingMoreRef.current = false;
    setIsLoading(true);
    setError(null);
    setItems([]);
    setPage(1);
    setTotalPages(1);
    try {
      const res = await getPublicStatuses({
        page: 1,
        limit: PAGE_SIZE,
        userId: onlyMine ? currentUser.id : undefined,
        excludeMine: !onlyMine,
      });
      if (reqSeq !== feedRequestSeqRef.current) return;
      setItems(filterForActiveTab(res.items));
      setPage(res.pagination.page);
      setTotalPages(res.pagination.totalPages);
    } catch (err) {
      if (reqSeq !== feedRequestSeqRef.current) return;
      setError(err instanceof Error ? err.message : "Failed to load statuses");
    } finally {
      if (reqSeq === feedRequestSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [currentUser.id, filterForActiveTab, onlyMine]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current || page >= totalPages) return;
    const reqSeq = feedRequestSeqRef.current;
    loadingMoreRef.current = true;
    setIsLoadingMore(true);
    try {
      const nextPage = page + 1;
      const res = await getPublicStatuses({
        page: nextPage,
        limit: PAGE_SIZE,
        userId: onlyMine ? currentUser.id : undefined,
        excludeMine: !onlyMine,
      });
      if (reqSeq !== feedRequestSeqRef.current) return;
      const filteredNext = filterForActiveTab(res.items);
      setItems((prev) => {
        const seen = new Set(prev.map((s) => s.id));
        const next = filteredNext.filter((s) => !seen.has(s.id));
        return [...prev, ...next];
      });
      setPage(res.pagination.page);
      setTotalPages(res.pagination.totalPages);
    } catch {
      // Non-fatal pagination error
    } finally {
      if (reqSeq === feedRequestSeqRef.current) {
        loadingMoreRef.current = false;
        setIsLoadingMore(false);
      }
    }
  }, [currentUser.id, filterForActiveTab, onlyMine, page, totalPages]);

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
        const belongsToMine = found.userId === currentUser.id;
        if (belongsToMine !== onlyMine) {
          fetchedTargetRef.current = null;
          setOnlyMine(belongsToMine);
          return;
        }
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
  }, [targetStatusId, onlyMine, isLoading, items, currentUser.id, onClearTargetStatus]);

  useEffect(() => {
    if (!composerOpen) return;
    void getVideoStatusQuota()
      .then((q) => setVideoQuota(q))
      .catch(() => {});
  }, [composerOpen]);

  useEffect(() => {
    if (!lastCompletedVideoUpload) return;
    if (handledVideoJobsRef.current.has(lastCompletedVideoUpload.jobId)) return;
    handledVideoJobsRef.current.add(lastCompletedVideoUpload.jobId);

    setVideoQuota(lastCompletedVideoUpload.quota);
    if (onlyMine) {
      const confirmed = lastCompletedVideoUpload.status;
      setItems((prev) => [
        confirmed,
        ...prev.filter((s) => s.id !== confirmed.id),
      ]);
    }
  }, [lastCompletedVideoUpload, onlyMine]);

  const clearSelectedImage = () => {
    if (imagePreviewUrl) {
      URL.revokeObjectURL(imagePreviewUrl);
    }
    setImagePreviewUrl(null);
    setImageFile(null);
  };

  const clearSelectedVideo = () => {
    if (videoPreviewUrl) {
      URL.revokeObjectURL(videoPreviewUrl);
    }
    setVideoPreviewUrl(null);
    setVideoFile(null);
    setVideoMeta(null);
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
    clearSelectedVideo();
    setSelectedBgColor(null);
    setColorMenuOpen(false);
    setComposerError(null);
    setImageFile(file);
    setImagePreviewUrl(URL.createObjectURL(file));
  };

  const handleSelectVideoFile = (file: File | undefined) => {
    if (!file) return;
    if (videoQuota && videoQuota.remaining <= 0) {
      setComposerError(
        "Daily limit reached: maximum 3 video statuses per 24 hours."
      );
      return;
    }
    const baseMime = file.type.split(";")[0]?.trim().toLowerCase() || "";
    if (!ALLOWED_VIDEO_MIMES.has(baseMime)) {
      setComposerError(
        "Unsupported video format. Allowed: MP4, WebM, MOV, M4V, 3GP."
      );
      return;
    }
    if (file.size > MAX_RAW_CLIENT_VIDEO_BYTES) {
      setComposerError(
        "Video exceeds the 1 GB browser processing limit. Please choose a smaller file."
      );
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const probe = document.createElement("video");
    probe.preload = "metadata";
    probe.onloadedmetadata = () => {
      const duration = probe.duration;
      const width = probe.videoWidth;
      const height = probe.videoHeight;
      if (!Number.isFinite(duration) || duration <= 0 || width <= 0 || height <= 0) {
        URL.revokeObjectURL(objectUrl);
        setComposerError("Unable to read video metadata. Please choose another file.");
        return;
      }
      if (duration > MAX_STATUS_VIDEO_DURATION_SECONDS) {
        URL.revokeObjectURL(objectUrl);
        setComposerError("Video duration cannot exceed 30 seconds.");
        return;
      }
      if (file.size > MAX_OPTIMIZED_VIDEO_BYTES) {
        try {
          planAdaptiveVideoBitrate({
            durationSeconds: duration,
            width,
            height,
          });
        } catch (err) {
          URL.revokeObjectURL(objectUrl);
          setComposerError(
            err instanceof Error
              ? err.message
              : "Video cannot fit within 50 MB at its original resolution."
          );
          return;
        }
      }
      clearSelectedImage();
      clearSelectedVideo();
      setSelectedBgColor(null);
      setColorMenuOpen(false);
      setComposerError(null);
      setVideoFile(file);
      setVideoPreviewUrl(objectUrl);
      setVideoMeta({
        durationSeconds: Number(duration.toFixed(2)),
        width,
        height,
      });
    };
    probe.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setComposerError("Unable to load video file.");
    };
    probe.src = objectUrl;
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
    if (!trimmed && !imageFile && !videoFile) {
      setComposerError("Write something or add a photo or video to publish.");
      return;
    }
    if (!imageFile && !videoFile && textContent.length > MAX_TEXT_STATUS_LENGTH) {
      setComposerError("Text Status cannot exceed 500 characters.");
      return;
    }

    if (videoFile && videoMeta) {
      const result = startVideoUpload({
        file: videoFile,
        durationSeconds: videoMeta.durationSeconds,
        width: videoMeta.width,
        height: videoMeta.height,
        caption: trimmed || undefined,
        musicTrackId: selectedMusic?.trackId,
        musicStartSeconds: selectedMusic?.startSeconds,
        musicEndSeconds: selectedMusic?.endSeconds,
      });
      if (!result.started) {
        setComposerError(
          result.reason || "A Video Status upload is already in progress."
        );
        return;
      }

      setTextContent("");
      setSelectedBgColor(null);
      setColorMenuOpen(false);
      setSelectedMusic(null);
      clearSelectedImage();
      clearSelectedVideo();
      setUploadProgress(0);
      setUploadStage("");
      setComposerError(null);
      setComposerOpen(false);
      return;
    }

    setComposerError(null);
    setPosting(true);
    try {
      let created: StatusItem;
      if (imageFile) {
        setUploadProgress(5);
        setUploadStage("Uploading photo...");
        created = await createImageStatus(
          {
            file: imageFile,
            fileName: imageFile.name,
            mimeType: imageFile.type || "image/jpeg",
            caption: trimmed || undefined,
            musicTrackId: selectedMusic?.trackId,
            musicStartSeconds: selectedMusic?.startSeconds,
            musicEndSeconds: selectedMusic?.endSeconds,
          },
          (pct) => setUploadProgress(pct)
        );
      } else {
        created = await createTextStatus({
          textContent: trimmed,
          backgroundColor: selectedBgColor ?? undefined,
          musicTrackId: selectedMusic?.trackId,
          musicStartSeconds: selectedMusic?.startSeconds,
          musicEndSeconds: selectedMusic?.endSeconds,
        });
      }

      if (onlyMine) {
        setItems((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
      } else {
        setOnlyMine(true);
      }
      setTextContent("");
      setSelectedBgColor(null);
      setColorMenuOpen(false);
      setSelectedMusic(null);
      clearSelectedImage();
      clearSelectedVideo();
      setUploadProgress(0);
      setUploadStage("");
      setComposerOpen(false);
      setActiveIndex(0);
      scrollContainerRef.current?.scrollTo({ top: 0, behavior: "smooth" });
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

  const itemsRef = useRef(items);
  itemsRef.current = items;
  const inFlightReactionRef = useRef<Set<string>>(new Set());
  const desiredReactionRef = useRef<Map<string, boolean>>(new Map());
  const reactionSnapshotRef = useRef<
    Map<string, { reactedByMe: boolean; reactionCount: number }>
  >(new Map());

  const handleToggleReaction = useCallback(async (statusId: string) => {
    const targetItem = itemsRef.current.find((s) => s.id === statusId);
    if (!targetItem) return;

    const currentReacted = Boolean(targetItem.reactedByMe);
    const currentCount = targetItem.reactionCount ?? 0;

    if (!inFlightReactionRef.current.has(statusId)) {
      reactionSnapshotRef.current.set(statusId, {
        reactedByMe: currentReacted,
        reactionCount: currentCount,
      });
    }

    const nextReacted = !currentReacted;
    const nextCount = Math.max(0, currentCount + (nextReacted ? 1 : -1));

    setItems((prev) =>
      prev.map((s) =>
        s.id === statusId
          ? { ...s, reactedByMe: nextReacted, reactionCount: nextCount }
          : s
      )
    );

    desiredReactionRef.current.set(statusId, nextReacted);
    if (inFlightReactionRef.current.has(statusId)) {
      return;
    }

    inFlightReactionRef.current.add(statusId);
    try {
      while (desiredReactionRef.current.has(statusId)) {
        const desired = desiredReactionRef.current.get(statusId)!;
        desiredReactionRef.current.delete(statusId);
        const result = await toggleStatusReaction(statusId, desired);
        if (!desiredReactionRef.current.has(statusId)) {
          setItems((prev) =>
            prev.map((s) =>
              s.id === statusId
                ? {
                    ...s,
                    reactionCount: result.reactionCount,
                    reactedByMe: result.reactedByMe,
                  }
                : s
            )
          );
        }
      }
    } catch {
      desiredReactionRef.current.delete(statusId);
      const snapshot = reactionSnapshotRef.current.get(statusId);
      if (snapshot) {
        setItems((prev) =>
          prev.map((s) =>
            s.id === statusId
              ? {
                  ...s,
                  reactedByMe: snapshot.reactedByMe,
                  reactionCount: snapshot.reactionCount,
                }
              : s
          )
        );
      }
    } finally {
      inFlightReactionRef.current.delete(statusId);
      reactionSnapshotRef.current.delete(statusId);
    }
  }, []);

  const reelAudioRef = useRef<HTMLAudioElement | null>(null);
  const reelMusicBoundsRef = useRef<{ start: number; end: number } | null>(null);

  useEffect(() => {
    return () => {
      if (reelAudioRef.current) {
        reelAudioRef.current.pause();
        reelAudioRef.current.src = "";
        reelAudioRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const activeStatus =
      !isLoading && !composerOpen && !musicPickerOpen
        ? items[activeIndex]
        : undefined;
    const music = activeStatus?.music ?? null;

    if (!music) {
      reelMusicBoundsRef.current = null;
      if (reelAudioRef.current) {
        reelAudioRef.current.pause();
      }
      return;
    }

    if (!reelAudioRef.current) {
      const audio = new Audio();
      audio.preload = "metadata";
      audio.addEventListener("timeupdate", () => {
        const bounds = reelMusicBoundsRef.current;
        if (bounds && audio.currentTime >= bounds.end) {
          audio.currentTime = bounds.start;
        }
      });
      reelAudioRef.current = audio;
    }

    const audio = reelAudioRef.current;
    reelMusicBoundsRef.current = {
      start: music.startSeconds,
      end: music.endSeconds,
    };
    audio.muted = isMusicMuted;

    if (audio.src !== music.track.audioUrl) {
      audio.src = music.track.audioUrl;
      audio.currentTime = music.startSeconds;
    } else if (
      audio.currentTime < music.startSeconds ||
      audio.currentTime >= music.endSeconds
    ) {
      audio.currentTime = music.startSeconds;
    }

    if (!isMusicMuted) {
      void audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  }, [activeIndex, composerOpen, isLoading, isMusicMuted, items, musicPickerOpen]);

  const handleToggleMusicMute = useCallback(() => {
    setIsMusicMuted((prev) => {
      const next = !prev;
      const audio = reelAudioRef.current;
      if (audio) {
        audio.muted = next;
        if (!next && reelMusicBoundsRef.current) {
          void audio.play().catch(() => {});
        } else if (next) {
          audio.pause();
        }
      }
      return next;
    });
  }, []);

  useEffect(() => {
    return onStatusReactionUpdated((payload) => {
      if (inFlightReactionRef.current.has(payload.statusId)) {
        return;
      }
      setItems((prev) =>
        prev.map((s) =>
          s.id === payload.statusId
            ? {
                ...s,
                reactionCount: payload.reactionCount,
                ...(payload.userId === currentUser.id
                  ? { reactedByMe: payload.reacted }
                  : {}),
              }
            : s
        )
      );
    });
  }, [currentUser.id]);

  const isMediaMode = Boolean(imageFile || videoFile);
  const exceedsTextLimit =
    !isMediaMode && textContent.length > MAX_TEXT_STATUS_LENGTH;
  const canPost =
    Boolean(hasTypedText || imageFile || videoFile) &&
    !exceedsTextLimit &&
    !posting;

  const scrollToReelIndex = useCallback(
    (nextIndex: number) => {
      const container = scrollContainerRef.current;
      if (!container || items.length === 0) return;
      const clamped = Math.max(0, Math.min(items.length - 1, nextIndex));
      const slideHeight = container.clientHeight;
      if (slideHeight <= 0) return;
      container.scrollTo({
        top: clamped * slideHeight,
        behavior: "smooth",
      });
      setActiveIndex(clamped);
    },
    [items.length]
  );

  const handleReelScroll = useCallback(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const slideHeight = container.clientHeight;
    if (slideHeight <= 0) return;
    const nextIdx = Math.round(container.scrollTop / slideHeight);
    setActiveIndex((prev) => (prev === nextIdx ? prev : nextIdx));
  }, []);

  useEffect(() => {
    setActiveIndex(0);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [onlyMine]);

  useEffect(() => {
    if (
      items.length > 0 &&
      activeIndex >= items.length - 2 &&
      hasMore &&
      !isLoadingMore
    ) {
      void loadMore();
    }
  }, [activeIndex, items.length, hasMore, isLoadingMore, loadMore]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        composerOpen ||
        Boolean(confirmDeleteId) ||
        Boolean(sharingStatus)
      ) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "ArrowDown" || e.key === "PageDown" || e.key === "j") {
        e.preventDefault();
        scrollToReelIndex(activeIndex + 1);
      } else if (e.key === "ArrowUp" || e.key === "PageUp" || e.key === "k") {
        e.preventDefault();
        scrollToReelIndex(activeIndex - 1);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    activeIndex,
    composerOpen,
    confirmDeleteId,
    scrollToReelIndex,
    sharingStatus,
  ]);

  return (
    <div className="relative flex h-full min-h-0 w-full flex-col overflow-hidden bg-transparent text-foreground">
      {/* Compact Floating Header */}
      <div className="z-20 shrink-0 px-3 pt-2.5 pb-1 sm:px-6">
        <div className="mx-auto flex h-12 w-full max-w-[600px] items-center gap-2 rounded-2xl border border-border/60 bg-card/85 px-2.5 shadow-sm backdrop-blur-md sm:px-3.5">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to chats"
              className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground md:hidden"
            >
              <ArrowLeft className="size-4" />
            </button>
          )}

          <div
            role="tablist"
            aria-label="Status feed filter"
            className="mx-auto grid w-full max-w-[260px] flex-1 grid-cols-2"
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
              <span>My Day</span>
              <span
                aria-hidden="true"
                className={cn(
                  "absolute bottom-0 left-1/2 h-[3px] -translate-x-1/2 rounded-full bg-[#1d9bf0] transition-all duration-200",
                  onlyMine ? "w-16 opacity-100" : "w-0 opacity-0"
                )}
              />
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              onClick={() => setComposerOpen(true)}
              className="h-8 cursor-pointer rounded-full bg-primary px-3 text-xs font-semibold text-primary-foreground shadow-none hover:bg-primary/90"
            >
              <Plus className="mr-1 size-3.5" />
              New
            </Button>
            <button
              type="button"
              onClick={() => void loadInitial()}
              aria-label="Refresh statuses"
              title="Refresh"
              className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground"
            >
              <RefreshCw
                className={cn("size-4", isLoading && "animate-spin")}
              />
            </button>
          </div>
        </div>
      </div>

      {unavailableStatusNotice && (
        <div className="z-20 shrink-0 border-b border-destructive/30 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
          <div className="mx-auto flex max-w-[680px] items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertCircle className="size-4 shrink-0" />
              <span>
                Status unavailable — this post may have been deleted or expired.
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
        </div>
      )}

      {/* Full-Screen Vertical Snap-Scroll Reels Viewport */}
      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollContainerRef}
          onScroll={handleReelScroll}
          className="no-scrollbar h-full w-full snap-y snap-mandatory overflow-y-auto overscroll-y-contain scroll-smooth"
        >
          {isLoading ? (
            <StatusPostSkeleton />
          ) : error ? (
            <div className="flex h-full min-h-full w-full items-center justify-center px-4">
              <div
                className={cn(
                  REEL_CARD_CLASS,
                  "flex w-full max-w-[460px] flex-col items-center justify-center gap-3 px-6 py-12 text-center"
                )}
              >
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
            </div>
          ) : items.length === 0 ? (
            <div className="flex h-full min-h-full w-full items-center justify-center px-4">
              <div
                className={cn(
                  REEL_CARD_CLASS,
                  "flex w-full max-w-[460px] flex-col items-center justify-center gap-3 px-6 py-14 text-center"
                )}
              >
                <p className="text-base font-semibold text-foreground">
                  {onlyMine
                    ? "No Status posts from you yet"
                    : "No Status posts yet"}
                </p>
                <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
                  Share a thought or photo. Public Status posts stay visible for
                  24 hours.
                </p>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setComposerOpen(true)}
                  className="mt-1 cursor-pointer rounded-full"
                >
                  <Plus className="mr-1.5 size-4" />
                  Create Status
                </Button>
              </div>
            </div>
          ) : (
            <>
              {items.map((status, idx) => (
                <StatusPostRow
                  key={status.id}
                  status={status}
                  isMine={status.userId === currentUser.id}
                  isDeleting={deletingId === status.id}
                  isOpeningChat={openingChatForId === status.id}
                  isActive={
                    idx === activeIndex && !composerOpen && !musicPickerOpen
                  }
                  isHighlighted={highlightedStatusId === status.id}
                  isMusicMuted={isMusicMuted}
                  onToggleMusicMute={handleToggleMusicMute}
                  onRequestDelete={setConfirmDeleteId}
                  onRequestShare={setSharingStatus}
                  onToggleReaction={(id) => void handleToggleReaction(id)}
                  onOpenChat={onOpenChatWithUser ? handleOpenChat : undefined}
                />
              ))}

              {isLoadingMore && <StatusPostSkeleton />}

              <div ref={sentinelRef} className="h-px w-full shrink-0" />
            </>
          )}
        </div>

        {/* Desktop Reels Navigation Controls */}
        {!isLoading && !error && items.length > 0 && (
          <div className="pointer-events-none absolute right-5 top-1/2 z-10 hidden -translate-y-1/2 flex-col items-center gap-2.5 md:flex">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={activeIndex <= 0}
              onClick={() => scrollToReelIndex(activeIndex - 1)}
              aria-label="Previous Status"
              title="Previous Status (Up Arrow)"
              className="pointer-events-auto size-10 cursor-pointer rounded-full border border-border/70 bg-card/90 text-foreground shadow-md backdrop-blur-md hover:bg-card hover:text-foreground disabled:opacity-35"
            >
              <ChevronUp className="size-5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={activeIndex >= items.length - 1}
              onClick={() => scrollToReelIndex(activeIndex + 1)}
              aria-label="Next Status"
              title="Next Status (Down Arrow)"
              className="pointer-events-auto size-10 cursor-pointer rounded-full border border-border/70 bg-card/90 text-foreground shadow-md backdrop-blur-md hover:bg-card hover:text-foreground disabled:opacity-35"
            >
              <ChevronDown className="size-5" />
            </Button>
          </div>
        )}
      </div>

      {/* Create Status Composer Dialog */}
      <Dialog open={composerOpen} onOpenChange={setComposerOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Share Moments</DialogTitle>
            <DialogDescription>
             Share your moments. They'll disappear after 24 hours.
            </DialogDescription>
          </DialogHeader>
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
                  isMediaMode ? MAX_IMAGE_CAPTION_LENGTH : MAX_TEXT_STATUS_LENGTH
                }
                rows={3}
                placeholder="What's Happening Today?"
                className="min-h-16 flex-1 resize-none border-none bg-transparent px-1 py-1.5 text-[15px] leading-relaxed shadow-none focus-visible:ring-0 dark:bg-transparent"
              />
            </div>

            {videoPreviewUrl ? (
              <div className={cn(STATUS_STAGE_CLASS, "bg-black")}>
                <video
                  src={videoPreviewUrl}
                  controls
                  playsInline
                  className="h-full w-full object-contain"
                />
                {videoMeta && (
                  <span className="absolute left-2.5 top-2.5 rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-medium tabular-nums text-white">
                    {Math.round(videoMeta.durationSeconds)}s · {videoMeta.width}×
                    {videoMeta.height}
                    {videoFile && videoFile.size > MAX_OPTIMIZED_VIDEO_BYTES
                      ? " · Auto-optimize ≤50 MB"
                      : ""}
                  </span>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  size="icon-sm"
                  onClick={clearSelectedVideo}
                  aria-label="Remove video"
                  className="absolute right-2.5 top-2.5 size-8 cursor-pointer rounded-full bg-black/65 text-white hover:bg-black/85"
                >
                  <X className="size-4" />
                </Button>
              </div>
            ) : imagePreviewUrl ? (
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

            {selectedMusic && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/10 px-3 py-2 text-xs">
                <div className="flex min-w-0 items-center gap-2">
                  <Music2 className="size-4 shrink-0 text-primary" />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-foreground">
                      {selectedMusic.track.title} — {selectedMusic.track.artist}
                    </p>
                    <p className="text-[11px] tabular-nums text-muted-foreground">
                      Segment: {selectedMusic.startSeconds}s –{" "}
                      {selectedMusic.endSeconds}s
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setMusicPickerOpen(true)}
                    className="h-7 cursor-pointer px-2 text-[11px]"
                  >
                    Change
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Remove music"
                    onClick={() => setSelectedMusic(null)}
                    className="size-7 cursor-pointer rounded-full text-muted-foreground hover:text-destructive"
                  >
                    <X className="size-3.5" />
                  </Button>
                </div>
              </div>
            )}

            {posting && uploadProgress > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="truncate">
                    {uploadStage || "Publishing..."}
                  </span>
                  <span className="shrink-0 tabular-nums font-medium">
                    {uploadProgress}%
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-150"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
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

                <input
                  ref={videoFileInputRef}
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime,video/x-m4v,video/3gpp"
                  className="hidden"
                  onChange={(e) => {
                    handleSelectVideoFile(e.target.files?.[0]);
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

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={
                    posting || isVideoUploadBusy || videoQuota?.remaining === 0
                  }
                  onClick={() => videoFileInputRef.current?.click()}
                  title={
                    isVideoUploadBusy
                      ? "Video upload in progress"
                      : videoQuota
                        ? `${videoQuota.remaining}/${videoQuota.limit} video uploads remaining today`
                        : "Upload video (max 30s)"
                  }
                  className="h-9 cursor-pointer rounded-lg px-3 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-45"
                >
                  <Video className="mr-1.5 size-4 text-primary" />
                  Video
                  {videoQuota && (
                    <span className="ml-1.5 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-muted-foreground">
                      {videoQuota.remaining}/{videoQuota.limit}
                    </span>
                  )}
                </Button>

                <Button
                  type="button"
                  variant={selectedMusic ? "secondary" : "ghost"}
                  size="sm"
                  disabled={posting}
                  onClick={() => setMusicPickerOpen(true)}
                  className="h-9 cursor-pointer rounded-lg px-3 text-xs font-medium text-foreground hover:bg-muted"
                >
                  <Music2 className="mr-1.5 size-4 text-primary" />
                  {selectedMusic ? "Change Music" : "Add Music"}
                </Button>

                {hasTypedText && !imageFile && !videoFile && (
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
                {!isMediaMode ? (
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
        </DialogContent>
      </Dialog>

      {/* Music Library Picker Dialog */}
      <MusicPickerDialog
        open={musicPickerOpen}
        onOpenChange={setMusicPickerOpen}
        initialSelection={selectedMusic}
        onSelectMusic={setSelectedMusic}
      />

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
    </div>
  );
}
