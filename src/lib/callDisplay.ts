import type { CallRecord } from "../types/chat";

export function formatCallDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return "";
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hrs > 0) {
    return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
  }
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

export type TimelineCallPresentation = {
  title: "Audio Call" | "Video Call" | "Missed Call";
  subtitle: string;
  variant: "missed" | "outgoing" | "incoming";
  isVideo: boolean;
  isOutgoing: boolean;
  timestampIso: string;
};

const FINALIZED_CALL_STATUSES = new Set<CallRecord["status"]>([
  "completed",
  "missed",
  "rejected",
  "cancelled",
  "failed",
  "busy",
]);

export function isFinalizedCall(call: CallRecord): boolean {
  return FINALIZED_CALL_STATUSES.has(call.status);
}

export function getCallTimelineTimestamp(call: CallRecord): string {
  return call.endedAt || call.startedAt || call.createdAt;
}

export function getTimelineCallPresentation(
  call: CallRecord,
  currentUserId: string
): TimelineCallPresentation {
  const isOutgoing = call.callerId === currentUserId;
  const isVideo = call.callType === "video";
  const timestampIso = getCallTimelineTimestamp(call);
  const durationLabel = formatCallDuration(call.durationSeconds);

  const wasAnswered =
    call.status === "completed" ||
    (call.status === "failed" &&
      (call.durationSeconds > 0 || Boolean(call.startedAt)));

  if (wasAnswered) {
    return {
      title: isVideo ? "Video Call" : "Audio Call",
      subtitle: durationLabel || "0s",
      variant: isOutgoing ? "outgoing" : "incoming",
      isVideo,
      isOutgoing,
      timestampIso,
    };
  }

  if (!isOutgoing) {
    const detail =
      call.status === "rejected"
        ? "Declined"
        : call.status === "busy"
          ? "Busy"
          : call.status === "failed"
            ? "Failed"
            : null;
    const typeLabel = isVideo ? "Video" : "Audio";

    return {
      title: "Missed Call",
      subtitle: detail ? `${typeLabel} · ${detail}` : typeLabel,
      variant: "missed",
      isVideo,
      isOutgoing,
      timestampIso,
    };
  }

  const callerReason =
    call.status === "rejected"
      ? "Declined"
      : call.status === "cancelled"
        ? "Cancelled"
        : call.status === "busy"
          ? "Busy"
          : call.status === "failed"
            ? "Failed"
            : "No answer";

  return {
    title: isVideo ? "Video Call" : "Audio Call",
    subtitle: callerReason,
    variant: "outgoing",
    isVideo,
    isOutgoing,
    timestampIso,
  };
}
