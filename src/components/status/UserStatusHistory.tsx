"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CircleDot,
  Globe,
  Loader2,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  deleteStatus,
  getMyStatuses,
  getPublicStatuses,
  resolveStatusImageUrl,
} from "@/lib/api";
import type { StatusItem } from "@/types/chat";

function formatShortTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function UserStatusHistory({
  userId,
  isOwnProfile = false,
  active = true,
}: {
  userId: string;
  isOwnProfile?: boolean;
  active?: boolean;
}) {
  const [statuses, setStatuses] = useState<StatusItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewStatus, setPreviewStatus] = useState<StatusItem | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadStatuses = useCallback(async () => {
    if (!userId || !active) return;
    setLoading(true);
    setError(null);
    try {
      if (isOwnProfile) {
        const mine = await getMyStatuses();
        setStatuses(mine);
      } else {
        const res = await getPublicStatuses({ page: 1, limit: 20, userId });
        setStatuses(res.items);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load status history"
      );
    } finally {
      setLoading(false);
    }
  }, [active, isOwnProfile, userId]);

  useEffect(() => {
    void loadStatuses();
  }, [loadStatuses]);

  const handleDelete = async (statusId: string) => {
    if (deletingId) return;
    setDeletingId(statusId);
    try {
      await deleteStatus(statusId);
      setStatuses((prev) => prev.filter((s) => s.id !== statusId));
      setPreviewStatus((prev) => (prev?.id === statusId ? null : prev));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to delete status"
      );
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section className="border-b px-4 py-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <CircleDot className="size-3.5 text-primary" />
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Status history
          </span>
        </div>
        <Link
          href="/status"
          className="text-xs font-medium text-primary hover:underline"
        >
          Open feed
        </Link>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-3 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" />
          <span>Loading status history...</span>
        </div>
      ) : error ? (
        <div className="flex items-center justify-between gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
          <span className="flex items-center gap-1.5 truncate">
            <AlertCircle className="size-3.5 shrink-0" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => void loadStatuses()}
            className="shrink-0 cursor-pointer font-semibold hover:underline"
          >
            <RefreshCw className="size-3.5" />
          </button>
        </div>
      ) : statuses.length === 0 ? (
        <p className="py-2 text-xs text-muted-foreground">
          No active public statuses in the last 24 hours.
        </p>
      ) : (
        <div className="grid grid-cols-3 gap-1.5">
          {statuses.map((item) => {
            const imgUrl =
              item.type === "image" && item.imageUrl
                ? resolveStatusImageUrl(item.imageUrl)
                : null;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setPreviewStatus(item)}
                className="group relative aspect-square cursor-pointer overflow-hidden rounded-lg border border-border/60 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                style={
                  item.type === "text"
                    ? { backgroundColor: item.backgroundColor || "#1f2c34" }
                    : undefined
                }
              >
                {item.type === "image" && imgUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={imgUrl}
                    alt={item.textContent || "Status image"}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center p-2">
                    <p className="line-clamp-4 text-center text-[11px] font-semibold leading-tight text-white">
                      {item.textContent}
                    </p>
                  </div>
                )}
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-1.5 py-1 text-[9px] font-medium text-white/90">
                  {formatShortTime(item.createdAt)}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <Dialog
        open={Boolean(previewStatus)}
        onOpenChange={(open) => {
          if (!open) setPreviewStatus(null);
        }}
      >
        <DialogContent className="overflow-hidden border-white/15 bg-[#111b21] p-0 text-white sm:max-w-md">
          <DialogHeader className="border-b border-white/10 px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <DialogTitle className="truncate text-sm font-semibold text-white">
                  {previewStatus?.author.name || "Status"}
                </DialogTitle>
                <DialogDescription className="flex items-center gap-1 text-xs text-white/65">
                  <Globe className="size-3" />
                  Public ·{" "}
                  {previewStatus ? formatShortTime(previewStatus.createdAt) : ""}
                </DialogDescription>
              </div>
              {isOwnProfile && previewStatus && (
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={deletingId === previewStatus.id}
                  onClick={() => void handleDelete(previewStatus.id)}
                  className="h-8 cursor-pointer gap-1 rounded-full px-3 text-xs"
                >
                  {deletingId === previewStatus.id ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="size-3.5" />
                  )}
                  Delete
                </Button>
              )}
            </div>
          </DialogHeader>

          {previewStatus?.type === "image" && previewStatus.imageUrl ? (
            <div className="bg-black">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={resolveStatusImageUrl(previewStatus.imageUrl)}
                alt={previewStatus.textContent || "Status image"}
                className="max-h-[65vh] w-full object-contain"
              />
              {previewStatus.textContent && (
                <p className="border-t border-white/10 px-4 py-3 text-sm text-white">
                  {previewStatus.textContent}
                </p>
              )}
            </div>
          ) : (
            <div
              className="flex min-h-60 items-center justify-center p-6 text-center"
              style={{
                backgroundColor:
                  previewStatus?.backgroundColor || "#1f2c34",
              }}
            >
              <p className="whitespace-pre-wrap break-words text-lg font-semibold leading-snug text-white">
                {previewStatus?.textContent}
              </p>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
