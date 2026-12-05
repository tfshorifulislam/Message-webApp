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
  stoppedImmediately: boolean;
  scheduledStopAt: number | null;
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
  const gains: {
    disconnected: boolean;
    cancelled: boolean;
    exponentialRamps: number;
  }[] = [];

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
        stoppedImmediately: false,
        scheduledStopAt: null,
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
        stop(when?: number) {
          if (when === undefined || when <= ctx.currentTime) {
            rec.stoppedImmediately = true;
          } else {
            rec.scheduledStopAt = when;
          }
        },
        disconnect() {
          rec.disconnected = true;
        },
      };
    },
    createGain(): GainNodeLike {
      const gainRec = {
        disconnected: false,
        cancelled: false,
        exponentialRamps: 0,
      };
      gains.push(gainRec);
      return {
        gain: {
          setValueAtTime() {},
          linearRampToValueAtTime() {},
          exponentialRampToValueAtTime() {
            gainRec.exponentialRamps += 1;
          },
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
  it("plays melodic outgoing ringback chime and stops all voices immediately on end", () => {
    const fake = createFakeAudioContext({ initialState: "running" });
    const controller = new RingtoneController({
      createAudioContext: () => fake.ctx,
    });

    controller.setSourceState("direct", "outgoing");
    assert.equal(controller.getActiveMode(), "outgoing");
    // F4 + C5 fundamental + warm 2nd harmonics for first chime
    assert.equal(fake.oscillators.length, 4);
    assert.ok(
      fake.oscillators.every(
        (osc) => osc.started && !osc.stoppedImmediately && osc.scheduledStopAt !== null
      )
    );
    assert.ok(fake.gains.every((g) => g.exponentialRamps === 1));

    controller.setSourceState("direct", "none");
    assert.equal(controller.getActiveMode(), "none");
    assert.ok(
      fake.oscillators.every(
        (osc) => osc.stoppedImmediately && osc.disconnected
      )
    );
    assert.ok(fake.gains.every((g) => g.cancelled && g.disconnected));

    controller.dispose();
  });

  it("cancels pending melodic segments immediately when incoming call stops mid-phrase", async () => {
    const fake = createFakeAudioContext({ initialState: "running" });
    const controller = new RingtoneController({
      createAudioContext: () => fake.ctx,
    });

    controller.setSourceState("direct", "incoming");
    const firstSegmentOscCount = fake.oscillators.length;
    assert.ok(firstSegmentOscCount > 0);

    // Stop immediately before the 150ms second note fires
    controller.setSourceState("direct", "none");
    await new Promise((r) => setTimeout(r, 200));

    assert.equal(fake.oscillators.length, firstSegmentOscCount);
    assert.ok(fake.oscillators.every((osc) => osc.stoppedImmediately));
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
    assert.ok(fake.oscillators.every((osc) => osc.stoppedImmediately));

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
