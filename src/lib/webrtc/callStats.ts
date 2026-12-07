import type { Room } from "livekit-client";

export interface CallMediaStatsSnapshot {
  timestampMs: number;
  outboundVideo: {
    width: number;
    height: number;
    fps: number;
    bitrateKbps: number;
    codec: string | null;
    qualityLimitationReason: string | null;
    bytesSent: number;
  };
  inboundVideo: {
    width: number;
    height: number;
    fps: number;
    bitrateKbps: number;
    codec: string | null;
    packetLossPct: number;
    jitterMs: number;
    bytesReceived: number;
    packetsReceived: number;
    packetsLost: number;
  };
  audio: {
    outboundBitrateKbps: number;
    inboundBitrateKbps: number;
    codec: string | null;
    packetLossPct: number;
    jitterMs: number;
    bytesSent: number;
    bytesReceived: number;
    packetsReceived: number;
    packetsLost: number;
  };
  rttMs: number;
}

function resolveCodecName(
  codecs: Map<string, Record<string, unknown>>,
  codecId: unknown
): string | null {
  if (typeof codecId !== "string") return null;
  const entry = codecs.get(codecId);
  const mime = typeof entry?.mimeType === "string" ? entry.mimeType : null;
  if (!mime) return null;
  const slashIdx = mime.indexOf("/");
  return slashIdx >= 0 ? mime.slice(slashIdx + 1).toUpperCase() : mime.toUpperCase();
}

export function parseRtcStatsReports(
  reports: RTCStatsReport[],
  prev?: CallMediaStatsSnapshot | null,
  nowMs = Date.now()
): CallMediaStatsSnapshot {
  const codecs = new Map<string, Record<string, unknown>>();
  for (const report of reports) {
    report.forEach((stat) => {
      const s = stat as Record<string, unknown>;
      if (s.type === "codec" && typeof s.id === "string") {
        codecs.set(s.id, s);
      }
    });
  }

  let outWidth = 0;
  let outHeight = 0;
  let outFps = 0;
  let outVideoBytes = 0;
  let outVideoCodec: string | null = null;
  let qualityLimitationReason: string | null = null;

  let inWidth = 0;
  let inHeight = 0;
  let inFps = 0;
  let inVideoBytes = 0;
  let inVideoCodec: string | null = null;
  let inVideoPacketsRecv = 0;
  let inVideoPacketsLost = 0;
  let inVideoJitterMs = 0;

  let outAudioBytes = 0;
  let inAudioBytes = 0;
  let audioCodec: string | null = null;
  let inAudioPacketsRecv = 0;
  let inAudioPacketsLost = 0;
  let inAudioJitterMs = 0;

  let rttMs = 0;

  for (const report of reports) {
    report.forEach((stat) => {
      const s = stat as Record<string, unknown>;

      if (s.type === "outbound-rtp" && s.kind === "video") {
        const bytes = typeof s.bytesSent === "number" ? s.bytesSent : 0;
        outVideoBytes += bytes;
        const w = typeof s.frameWidth === "number" ? s.frameWidth : 0;
        const h = typeof s.frameHeight === "number" ? s.frameHeight : 0;
        const fps = typeof s.framesPerSecond === "number" ? s.framesPerSecond : 0;
        if (w * h >= outWidth * outHeight) {
          outWidth = w;
          outHeight = h;
          outFps = Math.round(fps);
          outVideoCodec = resolveCodecName(codecs, s.codecId) ?? outVideoCodec;
          qualityLimitationReason =
            typeof s.qualityLimitationReason === "string"
              ? s.qualityLimitationReason
              : qualityLimitationReason;
        }
      } else if (s.type === "inbound-rtp" && s.kind === "video") {
        const bytes = typeof s.bytesReceived === "number" ? s.bytesReceived : 0;
        inVideoBytes += bytes;
        inVideoPacketsRecv +=
          typeof s.packetsReceived === "number" ? s.packetsReceived : 0;
        inVideoPacketsLost +=
          typeof s.packetsLost === "number" ? Math.max(0, s.packetsLost) : 0;
        const w = typeof s.frameWidth === "number" ? s.frameWidth : 0;
        const h = typeof s.frameHeight === "number" ? s.frameHeight : 0;
        const fps = typeof s.framesPerSecond === "number" ? s.framesPerSecond : 0;
        if (w * h >= inWidth * inHeight) {
          inWidth = w;
          inHeight = h;
          inFps = Math.round(fps);
          inVideoCodec = resolveCodecName(codecs, s.codecId) ?? inVideoCodec;
        }
        if (typeof s.jitter === "number") {
          inVideoJitterMs = Math.max(inVideoJitterMs, s.jitter * 1000);
        }
      } else if (s.type === "outbound-rtp" && s.kind === "audio") {
        outAudioBytes += typeof s.bytesSent === "number" ? s.bytesSent : 0;
        audioCodec = resolveCodecName(codecs, s.codecId) ?? audioCodec;
      } else if (s.type === "inbound-rtp" && s.kind === "audio") {
        inAudioBytes += typeof s.bytesReceived === "number" ? s.bytesReceived : 0;
        inAudioPacketsRecv +=
          typeof s.packetsReceived === "number" ? s.packetsReceived : 0;
        inAudioPacketsLost +=
          typeof s.packetsLost === "number" ? Math.max(0, s.packetsLost) : 0;
        audioCodec = resolveCodecName(codecs, s.codecId) ?? audioCodec;
        if (typeof s.jitter === "number") {
          inAudioJitterMs = Math.max(inAudioJitterMs, s.jitter * 1000);
        }
      } else if (
        s.type === "candidate-pair" &&
        (s.nominated === true || s.state === "succeeded") &&
        typeof s.currentRoundTripTime === "number"
      ) {
        rttMs = Math.max(rttMs, Math.round(s.currentRoundTripTime * 1000));
      }
    });
  }

  const dtSeconds =
    prev && nowMs > prev.timestampMs ? (nowMs - prev.timestampMs) / 1000 : 0;

  const calcKbps = (currBytes: number, prevBytes: number) => {
    if (dtSeconds <= 0 || currBytes < prevBytes) return 0;
    return Math.round(((currBytes - prevBytes) * 8) / dtSeconds / 1000);
  };

  const calcLossPct = (
    currRecv: number,
    currLost: number,
    prevRecv: number,
    prevLost: number
  ) => {
    const dRecv = prev ? Math.max(0, currRecv - prevRecv) : currRecv;
    const dLost = prev ? Math.max(0, currLost - prevLost) : currLost;
    const total = dRecv + dLost;
    if (total <= 0) return 0;
    return Number(((dLost / total) * 100).toFixed(2));
  };

  return {
    timestampMs: nowMs,
    outboundVideo: {
      width: outWidth,
      height: outHeight,
      fps: outFps,
      bitrateKbps: calcKbps(
        outVideoBytes,
        prev?.outboundVideo.bytesSent ?? outVideoBytes
      ),
      codec: outVideoCodec,
      qualityLimitationReason,
      bytesSent: outVideoBytes,
    },
    inboundVideo: {
      width: inWidth,
      height: inHeight,
      fps: inFps,
      bitrateKbps: calcKbps(
        inVideoBytes,
        prev?.inboundVideo.bytesReceived ?? inVideoBytes
      ),
      codec: inVideoCodec,
      packetLossPct: calcLossPct(
        inVideoPacketsRecv,
        inVideoPacketsLost,
        prev?.inboundVideo.packetsReceived ?? 0,
        prev?.inboundVideo.packetsLost ?? 0
      ),
      jitterMs: Number(inVideoJitterMs.toFixed(1)),
      bytesReceived: inVideoBytes,
      packetsReceived: inVideoPacketsRecv,
      packetsLost: inVideoPacketsLost,
    },
    audio: {
      outboundBitrateKbps: calcKbps(
        outAudioBytes,
        prev?.audio.bytesSent ?? outAudioBytes
      ),
      inboundBitrateKbps: calcKbps(
        inAudioBytes,
        prev?.audio.bytesReceived ?? inAudioBytes
      ),
      codec: audioCodec,
      packetLossPct: calcLossPct(
        inAudioPacketsRecv,
        inAudioPacketsLost,
        prev?.audio.packetsReceived ?? 0,
        prev?.audio.packetsLost ?? 0
      ),
      jitterMs: Number(inAudioJitterMs.toFixed(1)),
      bytesSent: outAudioBytes,
      bytesReceived: inAudioBytes,
      packetsReceived: inAudioPacketsRecv,
      packetsLost: inAudioPacketsLost,
    },
    rttMs,
  };
}

export async function collectRoomMediaStats(
  room: Room,
  prev?: CallMediaStatsSnapshot | null
): Promise<CallMediaStatsSnapshot | null> {
  const trackPromises: Promise<RTCStatsReport | undefined>[] = [];

  for (const pub of room.localParticipant.trackPublications.values()) {
    const track = pub.track as
      | { getRTCStatsReport?: () => Promise<RTCStatsReport | undefined> }
      | undefined;
    if (track && typeof track.getRTCStatsReport === "function") {
      trackPromises.push(track.getRTCStatsReport().catch(() => undefined));
    }
  }

  for (const rp of room.remoteParticipants.values()) {
    for (const pub of rp.trackPublications.values()) {
      const track = pub.track as
        | { getRTCStatsReport?: () => Promise<RTCStatsReport | undefined> }
        | undefined;
      if (pub.isSubscribed && track && typeof track.getRTCStatsReport === "function") {
        trackPromises.push(track.getRTCStatsReport().catch(() => undefined));
      }
    }
  }

  if (trackPromises.length === 0) return null;
  const reports = (await Promise.all(trackPromises)).filter(
    (r): r is RTCStatsReport => Boolean(r)
  );
  if (reports.length === 0) return null;
  return parseRtcStatsReports(reports, prev);
}
