import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  NOTIFICATION_SOUND_STORAGE_KEY,
  NotificationSoundController,
  type NotificationSoundStorage,
} from "./notificationSounds";
import type {
  AudioContextLike,
  GainNodeLike,
  OscillatorNodeLike,
} from "./webAudio";

function createFakeAudioContext(options?: {
  initialState?: AudioContextState;
  resumeResult?: "running" | "suspended" | "reject";
}) {
  let state: AudioContextState = options?.initialState ?? "running";
  const played: { frequency: number; startTime: number }[] = [];

  const ctx: AudioContextLike = {
    get state() {
      return state;
    },
    currentTime: 5,
    destination: {},
    resume() {
      if (options?.resumeResult === "reject") {
        return Promise.reject(new Error("Autoplay restricted"));
      }
      state = options?.resumeResult === "suspended" ? "suspended" : "running";
      return Promise.resolve();
    },
    close() {
      state = "closed";
      return Promise.resolve();
    },
    createOscillator(): OscillatorNodeLike {
      let freq = 0;
      return {
        type: "sine",
        frequency: {
          setValueAtTime(value: number) {
            freq = value;
          },
        },
        onended: null,
        connect() {},
        start(when = 0) {
          played.push({ frequency: freq, startTime: when });
        },
        stop() {},
        disconnect() {},
      };
    },
    createGain(): GainNodeLike {
      return {
        gain: {
          setValueAtTime() {},
          linearRampToValueAtTime() {},
          exponentialRampToValueAtTime() {},
          cancelScheduledValues() {},
        },
        connect() {},
        disconnect() {},
      };
    },
  };

  return { ctx, played };
}

function createMemoryStorage(
  initial: Record<string, string> = {}
): NotificationSoundStorage {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

describe("NotificationSoundController", () => {
  it("plays distinct incoming and outgoing message chimes", () => {
    let clock = 1000;
    const fake = createFakeAudioContext();
    const controller = new NotificationSoundController({
      createAudioContext: () => fake.ctx,
      storage: createMemoryStorage(),
      nowMs: () => clock,
    });

    controller.playIncoming("msg-1");
    const incomingFreqs = fake.played.map((p) => p.frequency);
    assert.ok(incomingFreqs.length >= 2);

    fake.played.length = 0;
    clock += 500;

    controller.playOutgoing("msg-2");
    const outgoingFreqs = fake.played.map((p) => p.frequency);
    assert.ok(outgoingFreqs.length >= 2);
    assert.notDeepEqual(incomingFreqs, outgoingFreqs);

    controller.dispose();
  });

  it("prevents duplicate sounds for the same message ID and rapid bursts", () => {
    let clock = 1000;
    const fake = createFakeAudioContext();
    const controller = new NotificationSoundController({
      createAudioContext: () => fake.ctx,
      storage: createMemoryStorage(),
      nowMs: () => clock,
    });

    controller.playIncoming("msg-1");
    const firstCount = fake.played.length;
    assert.ok(firstCount > 0);

    // Burst cooldown (< 140ms after msg-1 played) -> ignored
    clock += 50;
    controller.playIncoming("msg-2");
    assert.equal(fake.played.length, firstCount);

    // Same message ID re-delivered or updated after cooldown -> still ignored
    clock += 500;
    controller.playIncoming("msg-1");
    assert.equal(fake.played.length, firstCount);

    // After cooldown with a new message ID -> plays new message
    clock += 200;
    controller.playIncoming("msg-3");
    assert.ok(fake.played.length > firstCount);

    controller.dispose();
  });

  it("persists mute/unmute setting and suppresses playback when muted", () => {
    let clock = 1000;
    const storage = createMemoryStorage({
      [NOTIFICATION_SOUND_STORAGE_KEY]: "true",
    });
    const fake = createFakeAudioContext();
    const controller = new NotificationSoundController({
      createAudioContext: () => fake.ctx,
      storage,
      nowMs: () => clock,
    });

    assert.equal(controller.syncFromStorage(), true);
    controller.playIncoming("msg-1");
    controller.playOutgoing("msg-2");
    assert.equal(fake.played.length, 0);

    assert.equal(controller.toggleMuted(), false);
    assert.equal(storage.getItem(NOTIFICATION_SOUND_STORAGE_KEY), "false");

    clock += 500;
    controller.playIncoming("msg-3");
    assert.ok(fake.played.length > 0);

    controller.dispose();
  });

  it("respects browser autoplay restrictions without throwing", async () => {
    const errors: unknown[] = [];
    const fake = createFakeAudioContext({
      initialState: "suspended",
      resumeResult: "suspended",
    });
    const controller = new NotificationSoundController({
      createAudioContext: () => fake.ctx,
      storage: createMemoryStorage(),
      onError: (err) => errors.push(err),
    });

    controller.playIncoming("msg-1");
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(fake.played.length, 0);
    assert.equal(errors.length, 0);

    const rejectingFake = createFakeAudioContext({
      initialState: "suspended",
      resumeResult: "reject",
    });
    const rejectingController = new NotificationSoundController({
      createAudioContext: () => rejectingFake.ctx,
      storage: createMemoryStorage(),
      onError: (err) => errors.push(err),
    });

    rejectingController.playOutgoing("msg-2");
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(rejectingFake.played.length, 0);
    assert.equal(errors.length, 1);

    controller.dispose();
    rejectingController.dispose();
  });
});
