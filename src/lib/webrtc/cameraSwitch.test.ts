import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { switchCameraStreamAndTracks } from "./cameraSwitch";

function createFakeTrack(
  kind: "audio" | "video",
  id: string,
  deviceId?: string
): MediaStreamTrack & { stopped: boolean } {
  const track = {
    kind,
    id,
    enabled: true,
    readyState: "live",
    stopped: false,
    stop() {
      this.readyState = "ended";
      this.stopped = true;
    },
    getSettings() {
      return { deviceId };
    },
  };
  return track as unknown as MediaStreamTrack & { stopped: boolean };
}

class FakeMediaStream {
  private tracks: MediaStreamTrack[];
  constructor(tracks: MediaStreamTrack[] = []) {
    this.tracks = [...tracks];
  }
  getTracks() {
    return [...this.tracks];
  }
  getVideoTracks() {
    return this.tracks.filter((t) => t.kind === "video");
  }
  getAudioTracks() {
    return this.tracks.filter((t) => t.kind === "audio");
  }
  addTrack(track: MediaStreamTrack) {
    this.tracks.push(track);
  }
  removeTrack(track: MediaStreamTrack) {
    this.tracks = this.tracks.filter((t) => t !== track);
  }
}

describe("WebRTC Camera Switch", () => {
  it("switches from front to back camera, replaces track on all peers, and preserves audio", async () => {
    const prevMediaStream = globalThis.MediaStream;
    globalThis.MediaStream = FakeMediaStream as unknown as typeof MediaStream;

    try {
      const audioTrack = createFakeTrack("audio", "mic-1");
      const frontTrack = createFakeTrack("video", "front-1", "dev-front");
      const backTrack = createFakeTrack("video", "back-1", "dev-back");

      const localStream = new FakeMediaStream([
        audioTrack,
        frontTrack,
      ]) as unknown as MediaStream;

      const replacedTracksPeer1: MediaStreamTrack[] = [];
      const replacedTracksPeer2: MediaStreamTrack[] = [];

      const makePeer = (replaced: MediaStreamTrack[]) =>
        ({
          getTransceivers: () => [
            {
              sender: {
                track: frontTrack,
                replaceTrack: async (t: MediaStreamTrack) => {
                  replaced.push(t);
                },
              },
              receiver: { track: { kind: "video" } },
            },
          ],
          getSenders: () => [],
        }) as unknown as RTCPeerConnection;

      const fakeMediaDevices = {
        getUserMedia: async () =>
          new FakeMediaStream([backTrack]) as unknown as MediaStream,
      } as unknown as MediaDevices;

      const result = await switchCameraStreamAndTracks({
        localStream,
        peerConnections: [
          makePeer(replacedTracksPeer1),
          makePeer(replacedTracksPeer2),
        ],
        currentFacing: "user",
        isCameraOff: false,
        isAudioOnlyFallback: false,
        mediaDevices: fakeMediaDevices,
      });

      assert.equal(result.nextFacing, "environment");
      assert.equal(result.newVideoTrack.id, "back-1");
      assert.equal(frontTrack.stopped, true);
      assert.equal(audioTrack.stopped, false);
      assert.equal(replacedTracksPeer1[0].id, "back-1");
      assert.equal(replacedTracksPeer2[0].id, "back-1");
      assert.equal(result.updatedStream.getAudioTracks().length, 1);
      assert.equal(result.updatedStream.getVideoTracks()[0].id, "back-1");
    } finally {
      globalThis.MediaStream = prevMediaStream;
    }
  });

  it("handles mobile sensor lock (NotReadableError) by stopping old track first", async () => {
    const prevMediaStream = globalThis.MediaStream;
    globalThis.MediaStream = FakeMediaStream as unknown as typeof MediaStream;

    try {
      const frontTrack = createFakeTrack("video", "front-1", "dev-front");
      const backTrack = createFakeTrack("video", "back-1", "dev-back");
      const localStream = new FakeMediaStream([
        frontTrack,
      ]) as unknown as MediaStream;

      let callCount = 0;
      const fakeMediaDevices = {
        getUserMedia: async () => {
          callCount += 1;
          if (callCount === 1) {
            const err = new Error("Could not start video source");
            err.name = "NotReadableError";
            throw err;
          }
          // By the 2nd attempt, frontTrack must already be stopped
          assert.equal(frontTrack.stopped, true);
          return new FakeMediaStream([backTrack]) as unknown as MediaStream;
        },
      } as unknown as MediaDevices;

      const replaced: MediaStreamTrack[] = [];
      const pc = {
        getTransceivers: () => [
          {
            sender: {
              track: frontTrack,
              replaceTrack: async (t: MediaStreamTrack) => {
                replaced.push(t);
              },
            },
            receiver: { track: { kind: "video" } },
          },
        ],
        getSenders: () => [],
      } as unknown as RTCPeerConnection;

      const result = await switchCameraStreamAndTracks({
        localStream,
        peerConnections: [pc],
        currentFacing: "user",
        isCameraOff: false,
        isAudioOnlyFallback: false,
        mediaDevices: fakeMediaDevices,
      });

      assert.equal(callCount, 2);
      assert.equal(result.nextFacing, "environment");
      assert.equal(replaced[0].id, "back-1");
    } finally {
      globalThis.MediaStream = prevMediaStream;
    }
  });

  it("falls back to enumerateDevices when exact facingMode throws OverconstrainedError", async () => {
    const prevMediaStream = globalThis.MediaStream;
    globalThis.MediaStream = FakeMediaStream as unknown as typeof MediaStream;

    try {
      const frontTrack = createFakeTrack("video", "front-1", "dev-front");
      const backTrack = createFakeTrack("video", "back-1", "dev-back");
      const localStream = new FakeMediaStream([
        frontTrack,
      ]) as unknown as MediaStream;

      const fakeMediaDevices = {
        getUserMedia: async (constraints: MediaStreamConstraints) => {
          const video = constraints.video as MediaTrackConstraints;
          if (video && "facingMode" in video && typeof video.facingMode === "object") {
            const err = new Error("Overconstrained");
            err.name = "OverconstrainedError";
            throw err;
          }
          return new FakeMediaStream([backTrack]) as unknown as MediaStream;
        },
        enumerateDevices: async () => [
          { kind: "videoinput", deviceId: "dev-front", label: "Front Camera" },
          { kind: "videoinput", deviceId: "dev-back", label: "Back Camera" },
        ],
      } as unknown as MediaDevices;

      const pc = {
        getTransceivers: () => [
          {
            sender: {
              track: frontTrack,
              replaceTrack: async () => {},
            },
            receiver: { track: { kind: "video" } },
          },
        ],
        getSenders: () => [],
      } as unknown as RTCPeerConnection;

      const result = await switchCameraStreamAndTracks({
        localStream,
        peerConnections: [pc],
        currentFacing: "user",
        isCameraOff: false,
        isAudioOnlyFallback: false,
        mediaDevices: fakeMediaDevices,
      });

      assert.equal(result.nextFacing, "environment");
      assert.equal(result.newVideoTrack.id, "back-1");
    } finally {
      globalThis.MediaStream = prevMediaStream;
    }
  });

  it("throws meaningful error when no back camera is available", async () => {
    const prevMediaStream = globalThis.MediaStream;
    globalThis.MediaStream = FakeMediaStream as unknown as typeof MediaStream;

    try {
      const frontTrack = createFakeTrack("video", "front-1", "dev-front");
      const localStream = new FakeMediaStream([
        frontTrack,
      ]) as unknown as MediaStream;

      const fakeMediaDevices = {
        getUserMedia: async () => {
          const err = new Error("Not found");
          err.name = "OverconstrainedError";
          throw err;
        },
        enumerateDevices: async () => [
          { kind: "videoinput", deviceId: "dev-front", label: "Integrated Webcam" },
        ],
      } as unknown as MediaDevices;

      await assert.rejects(
        () =>
          switchCameraStreamAndTracks({
            localStream,
            peerConnections: [],
            currentFacing: "user",
            isCameraOff: false,
            isAudioOnlyFallback: false,
            mediaDevices: fakeMediaDevices,
          }),
        /Back camera is unavailable on this device/
      );
      assert.equal(frontTrack.stopped, false);
    } finally {
      globalThis.MediaStream = prevMediaStream;
    }
  });
});
