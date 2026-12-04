export type CameraFacingMode = "user" | "environment";

export function findVideoSender(
  pc: RTCPeerConnection
): RTCRtpSender | undefined {
  if (typeof pc.getTransceivers === "function") {
    const transceiver = pc
      .getTransceivers()
      .find(
        (t) =>
          t.sender?.track?.kind === "video" ||
          t.receiver?.track?.kind === "video"
      );
    if (transceiver?.sender) {
      return transceiver.sender;
    }
  }

  return pc.getSenders().find((s) => s.track?.kind === "video");
}

function buildVideoConstraints(
  facingMode: CameraFacingMode,
  exact: boolean,
  deviceId?: string
): MediaStreamConstraints {
  if (deviceId) {
    return {
      audio: false,
      video: {
        deviceId: { exact: deviceId },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        frameRate: { ideal: 30 },
      },
    };
  }

  return {
    audio: false,
    video: {
      facingMode: exact ? { exact: facingMode } : facingMode,
      width: { ideal: 1920 },
      height: { ideal: 1080 },
      frameRate: { ideal: 30 },
    },
  };
}

function isSensorBusyError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = (err as { name?: string }).name;
  return name === "NotReadableError" || name === "AbortError";
}

function isConstraintOrMissingCameraError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = (err as { name?: string }).name;
  return name === "OverconstrainedError" || name === "NotFoundError";
}

function isPermissionError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = (err as { name?: string }).name;
  return name === "NotAllowedError" || name === "PermissionDeniedError";
}

async function acquireFallbackDeviceStream(
  mediaDevices: MediaDevices,
  currentDeviceId: string | undefined,
  nextFacing: CameraFacingMode
): Promise<MediaStream | null> {
  if (typeof mediaDevices.enumerateDevices !== "function") {
    return null;
  }

  const devices = await mediaDevices.enumerateDevices();
  const videoInputs = devices.filter((d) => d.kind === "videoinput");
  if (videoInputs.length < 2) {
    return null;
  }

  const labelHint = nextFacing === "environment" ? /back|rear|environment/i : /front|user|face/i;
  const matchedByLabel = videoInputs.find(
    (d) => d.deviceId !== currentDeviceId && labelHint.test(d.label)
  );
  const alternate =
    matchedByLabel ?? videoInputs.find((d) => d.deviceId !== currentDeviceId);

  if (!alternate?.deviceId) {
    return null;
  }

  return mediaDevices.getUserMedia(
    buildVideoConstraints(nextFacing, false, alternate.deviceId)
  );
}

export interface SwitchCameraParams {
  localStream: MediaStream;
  peerConnections: RTCPeerConnection[];
  currentFacing: CameraFacingMode;
  isCameraOff: boolean;
  isAudioOnlyFallback: boolean;
  mediaDevices?: MediaDevices;
}

export interface SwitchCameraResult {
  nextFacing: CameraFacingMode;
  newVideoTrack: MediaStreamTrack;
  updatedStream: MediaStream;
}

export async function switchCameraStreamAndTracks({
  localStream,
  peerConnections,
  currentFacing,
  isCameraOff,
  isAudioOnlyFallback,
  mediaDevices = navigator.mediaDevices,
}: SwitchCameraParams): Promise<SwitchCameraResult> {
  if (!mediaDevices || typeof mediaDevices.getUserMedia !== "function") {
    throw new Error("Camera switching is not supported in this browser");
  }

  const nextFacing: CameraFacingMode =
    currentFacing === "user" ? "environment" : "user";
  const oldVideoTracks = localStream.getVideoTracks();
  const currentDeviceId = oldVideoTracks[0]?.getSettings?.().deviceId;
  let stoppedOldTracksEarly = false;

  const stopOldTracks = () => {
    for (const track of oldVideoTracks) {
      if (track.readyState !== "ended") {
        track.stop();
      }
    }
    stoppedOldTracksEarly = true;
  };

  let newVideoStream: MediaStream | null = null;

  try {
    // 1. Try exact facingMode first so multi-camera devices actually switch
    newVideoStream = await mediaDevices.getUserMedia(
      buildVideoConstraints(nextFacing, true)
    );
  } catch (err) {
    if (isPermissionError(err)) {
      throw new Error("Camera permission was denied");
    }

    // 2. Mobile OSes (Android/iOS) often lock the camera sensor until the active track is stopped
    if (isSensorBusyError(err)) {
      stopOldTracks();
      try {
        newVideoStream = await mediaDevices.getUserMedia(
          buildVideoConstraints(nextFacing, true)
        );
      } catch (retryErr) {
        if (isConstraintOrMissingCameraError(retryErr)) {
          newVideoStream = await acquireFallbackDeviceStream(
            mediaDevices,
            currentDeviceId,
            nextFacing
          );
        } else {
          // Restore original camera if switch failed after stopping old track
          try {
            const restored = await mediaDevices.getUserMedia(
              buildVideoConstraints(currentFacing, false, currentDeviceId)
            );
            const restoredTrack = restored.getVideoTracks()[0];
            if (restoredTrack) {
              for (const t of oldVideoTracks) localStream.removeTrack(t);
              localStream.addTrack(restoredTrack);
              for (const pc of peerConnections) {
                const sender = findVideoSender(pc);
                if (sender) await sender.replaceTrack(restoredTrack);
              }
            }
          } catch {
            // Ignore restore errors
          }
          throw retryErr;
        }
      }
    } else if (isConstraintOrMissingCameraError(err)) {
      // 3. Fallback to enumerateDevices if browser doesn't support facingMode: { exact }
      newVideoStream = await acquireFallbackDeviceStream(
        mediaDevices,
        currentDeviceId,
        nextFacing
      );
    } else {
      throw err;
    }
  }

  const newVideoTrack = newVideoStream?.getVideoTracks()[0] ?? null;
  if (!newVideoTrack) {
    if (stoppedOldTracksEarly) {
      try {
        const restored = await mediaDevices.getUserMedia(
          buildVideoConstraints(currentFacing, false, currentDeviceId)
        );
        const restoredTrack = restored.getVideoTracks()[0];
        if (restoredTrack) {
          for (const t of oldVideoTracks) localStream.removeTrack(t);
          localStream.addTrack(restoredTrack);
          for (const pc of peerConnections) {
            const sender = findVideoSender(pc);
            if (sender) await sender.replaceTrack(restoredTrack);
          }
        }
      } catch {
        // Ignore restore errors
      }
    }
    throw new Error(
      nextFacing === "environment"
        ? "Back camera is unavailable on this device"
        : "Front camera is unavailable on this device"
    );
  }

  newVideoTrack.enabled = !isCameraOff && !isAudioOnlyFallback;

  // Replace video track on all active RTCPeerConnections (1-to-1 and group)
  await Promise.all(
    peerConnections.map(async (pc) => {
      const sender = findVideoSender(pc);
      if (sender) {
        await sender.replaceTrack(newVideoTrack);
      }
    })
  );

  // Stop old video tracks only after successful replacement (if not already stopped)
  for (const oldTrack of oldVideoTracks) {
    if (!stoppedOldTracksEarly && oldTrack.readyState !== "ended") {
      oldTrack.stop();
    }
    localStream.removeTrack(oldTrack);
  }

  localStream.addTrack(newVideoTrack);

  return {
    nextFacing,
    newVideoTrack,
    updatedStream: new MediaStream(localStream.getTracks()),
  };
}
