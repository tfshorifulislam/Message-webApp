import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  RingtoneController,
  type AudioContextLike,
  type GainNodeLike,
  type OscillatorNodeLike,
} from "./ringtone";

type FakeOscRecord = {
  started: boolean;
  stopped: boolean;
  disconnected: boolean;
  frequencies: number[];
};

function createFakeAudioContext(options?: {
  initialState?: AudioContextState;
  resumeResult?: "running" | "suspended" | "reject";
  deferResume?: boolean;
}) {
  let state: AudioContextState = options?.initialState ?? "running";
  let resolveDeferredResume: (() => void) | null = null;
  let rejectDeferredResume: ((err: Error) => void) | null = null;

  const oscillators: FakeOscRecord[] = [];
  const gains: { disconnected: boolean; cancelled: boolean }[] = [];

  const ctx: AudioContextLike = {
    get state() {
      return state;
    },
    currentTime: 10,
    destination: {},
    resume() {
      if (options?.deferResume) {
        return new Promise<void>((resolve, reject) => {
          resolveDeferredResume = () => {
            if (options?.resumeResult !== "suspended") {
              state = "running";
            }
            resolve();
          };
          rejectDeferredResume = (err: Error) => reject(err);
        });
      }
      if (options?.resumeResult === "reject") {
        return Promise.reject(new Error("Autoplay blocked"));
      }
      state = options?.resumeResult === "suspended" ? "suspended" : "running";
      return Promise.resolve();
    },
    close() {
      state = "closed";
      return Promise.resolve();
    },
    createOscillator(): OscillatorNodeLike {
      const rec: FakeOscRecord = {
        started: false,
        stopped: false,
        disconnected: false,
        frequencies: [],
      };
      oscillators.push(rec);

      return {
        type: "sine",
        frequency: {
          setValueAtTime(value: number) {
            rec.frequencies.push(value);
          },
        },
        onended: null,
        connect() {},
        start() {
          rec.started = true;
        },
        stop() {
          rec.stopped = true;
        },
        disconnect() {
          rec.disconnected = true;
        },
      };
    },
    createGain(): GainNodeLike {
      const gainRec = { disconnected: false, cancelled: false };
      gains.push(gainRec);
      return {
        gain: {
          setValueAtTime() {},
          linearRampToValueAtTime() {},
          cancelScheduledValues() {
            gainRec.cancelled = true;
          },
        },
        connect() {},
        disconnect() {
          gainRec.disconnected = true;
        },
      };
    },
  };

  return {
    ctx,
    oscillators,
    gains,
    triggerDeferredResume: () => resolveDeferredResume?.(),
    failDeferredResume: (msg: string) =>
      rejectDeferredResume?.(new Error(msg)),
  };
}

describe("RingtoneController", () => {
  it("plays outgoing ringback tone and stops all voices immediately on end", () => {
    const fake = createFakeAudioContext({ initialState: "running" });
    const controller = new RingtoneController({
      createAudioContext: () => fake.ctx,
    });

    controller.setSourceState("direct", "outgoing");
    assert.equal(controller.getActiveMode(), "outgoing");
    assert.equal(fake.oscillators.length, 2); // 440Hz + 480Hz
    assert.ok(fake.oscillators.every((osc) => osc.started && !osc.stopped));

    controller.setSourceState("direct", "none");
    assert.equal(controller.getActiveMode(), "none");
    assert.ok(
      fake.oscillators.every((osc) => osc.stopped && osc.disconnected)
    );
    assert.ok(fake.gains.every((g) => g.cancelled && g.disconnected));

    controller.dispose();
  });

  it("prevents duplicate playback when same mode is set repeatedly or concurrently", () => {
    const fake = createFakeAudioContext({ initialState: "running" });
    const controller = new RingtoneController({
      createAudioContext: () => fake.ctx,
    });

    controller.setSourceState("direct", "incoming");
    const initialOscCount = fake.oscillators.length;
    assert.ok(initialOscCount > 0);

    // Repeating same source state should not restart or duplicate oscillators
    controller.setSourceState("direct", "incoming");
    assert.equal(fake.oscillators.length, initialOscCount);

    // Concurrent group ringing should not spawn overlapping audio
    controller.setSourceState("group", "incoming");
    assert.equal(fake.oscillators.length, initialOscCount);

    // Clearing direct falls back to group without restarting identical mode
    controller.setSourceState("direct", "none");
    assert.equal(controller.getActiveMode(), "incoming");
    assert.equal(fake.oscillators.length, initialOscCount);

    // Clearing remaining source stops all audio immediately
    controller.setSourceState("group", "none");
    assert.equal(controller.getActiveMode(), "none");
    assert.ok(fake.oscillators.every((osc) => osc.stopped));

    controller.dispose();
  });

  it("respects autoplay blocks and never starts phantom audio after call ends", async () => {
    const fake = createFakeAudioContext({
      initialState: "suspended",
      deferResume: true,
    });
    const controller = new RingtoneController({
      createAudioContext: () => fake.ctx,
    });

    controller.setSourceState("direct", "incoming");
    assert.equal(fake.oscillators.length, 0);

    // User declines before browser resume resolves
    controller.setSourceState("direct", "none");
    fake.triggerDeferredResume();
    await Promise.resolve();

    assert.equal(controller.getActiveMode(), "none");
    assert.equal(fake.oscillators.length, 0);

    controller.dispose();
  });

  it("handles suspended/rejected AudioContext resume and missing audio support gracefully", async () => {
    const errors: unknown[] = [];
    const fake = createFakeAudioContext({
      initialState: "suspended",
      resumeResult: "reject",
    });
    const controller = new RingtoneController({
      createAudioContext: () => fake.ctx,
      onError: (err) => errors.push(err),
    });

    controller.setSourceState("direct", "incoming");
    await new Promise((r) => setTimeout(r, 0));

    assert.equal(fake.oscillators.length, 0);
    assert.equal(errors.length, 1);
    controller.stopAll();
    controller.dispose();

    const noAudioController = new RingtoneController({
      createAudioContext: () => null,
    });
    assert.doesNotThrow(() => {
      noAudioController.unlock();
      noAudioController.setSourceState("direct", "outgoing");
      noAudioController.setSourceState("direct", "none");
      noAudioController.dispose();
    });
  });
});
