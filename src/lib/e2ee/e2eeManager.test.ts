import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
  DevicePreKeyBundleDto,
  DeviceSummaryDto,
} from "../api/e2ee.api";
import { E2eeManager, type E2eeApiAdapter } from "./e2eeManager";
import { decryptMediaArrayBuffer, encryptMediaBytes } from "./mediaCrypto";
import { CallinkSignalStore, MemoryKeyValueAdapter } from "./signalStore";

function createInMemoryServerE2eeBus() {
  const devices = new Map<
    string,
    {
      userId: string;
      deviceId: number;
      deviceName: string;
      registrationId: number;
      identityKey: string;
      signedPreKey: { keyId: number; publicKey: string; signature: string };
      oneTimePreKeys: { keyId: number; publicKey: string }[];
      isRevoked: boolean;
    }
  >();

  const makeApi = (actingUserId: string): E2eeApiAdapter => ({
    async registerDevice(input) {
      const k = `${actingUserId}:${input.deviceId}`;
      const existing = devices.get(k);
      if (existing?.isRevoked) throw new Error("DEVICE_REVOKED");
      // Verify no private keys are ever sent to server
      assert.equal("privKey" in input, false);
      devices.set(k, {
        userId: actingUserId,
        deviceId: input.deviceId,
        deviceName: input.deviceName || "Test",
        registrationId: input.registrationId,
        identityKey: input.identityKey,
        signedPreKey: input.signedPreKey,
        oneTimePreKeys: [...input.oneTimePreKeys],
        isRevoked: false,
      });
      const rec = devices.get(k)!;
      const summary: DeviceSummaryDto = {
        id: k,
        userId: actingUserId,
        deviceId: rec.deviceId,
        deviceName: rec.deviceName,
        registrationId: rec.registrationId,
        identityKey: rec.identityKey,
        signedPreKeyId: rec.signedPreKey.keyId,
        availablePreKeys: rec.oneTimePreKeys.length,
        isRevoked: false,
        revokedAt: null,
        createdAt: new Date().toISOString(),
        lastSeenAt: new Date().toISOString(),
      };
      return summary;
    },
    async listDevices() {
      return Array.from(devices.values())
        .filter((d) => d.userId === actingUserId)
        .map((d) => ({
          id: `${d.userId}:${d.deviceId}`,
          userId: d.userId,
          deviceId: d.deviceId,
          deviceName: d.deviceName,
          registrationId: d.registrationId,
          identityKey: d.identityKey,
          signedPreKeyId: d.signedPreKey.keyId,
          availablePreKeys: d.oneTimePreKeys.length,
          isRevoked: d.isRevoked,
          revokedAt: null,
          createdAt: new Date().toISOString(),
          lastSeenAt: new Date().toISOString(),
        }));
    },
    async replenishPreKeys(deviceId, input) {
      const rec = devices.get(`${actingUserId}:${deviceId}`);
      assert.ok(rec);
      rec.oneTimePreKeys.push(...input.oneTimePreKeys);
      return { availablePreKeys: rec.oneTimePreKeys.length };
    },
    async revokeDevice(deviceId) {
      const rec = devices.get(`${actingUserId}:${deviceId}`);
      assert.ok(rec);
      rec.isRevoked = true;
      rec.oneTimePreKeys = [];
      return { deviceId, revokedAt: new Date().toISOString() };
    },
    async getUserPreKeyBundles(userId, specificDeviceId, consume = true) {
      const out: DevicePreKeyBundleDto[] = [];
      for (const rec of devices.values()) {
        if (rec.userId !== userId || rec.isRevoked) continue;
        if (specificDeviceId && rec.deviceId !== specificDeviceId) continue;
        const pk = consume ? (rec.oneTimePreKeys.shift() ?? null) : null;
        out.push({
          userId: rec.userId,
          deviceId: rec.deviceId,
          registrationId: rec.registrationId,
          identityKey: rec.identityKey,
          signedPreKey: rec.signedPreKey,
          oneTimePreKey: pk,
        });
      }
      return out;
    },
  });

  return { makeApi };
}

describe("Signal Protocol E2eeManager", () => {
  it("establishes X3DH + Double Ratchet session, exchanges encrypted messages, and computes symmetric safety numbers", async () => {
    const bus = createInMemoryServerE2eeBus();
    const alice = new E2eeManager("user-alice", {
      store: new CallinkSignalStore("user-alice", new MemoryKeyValueAdapter()),
      api: bus.makeApi("user-alice"),
    });
    const bob = new E2eeManager("user-bob", {
      store: new CallinkSignalStore("user-bob", new MemoryKeyValueAdapter()),
      api: bus.makeApi("user-bob"),
    });

    const aliceDev = await alice.ensureInitialized("Alice Chrome");
    const bobDev = await bob.ensureInitialized("Bob Firefox");
    assert.ok(aliceDev > 0 && bobDev > 0);

    // 1. Alice encrypts for Bob (X3DH PreKeyWhisperMessage type 3)
    const enc1 = await alice.encryptPairwisePayload(["user-bob"], {
      kind: "text",
      text: "Hello Bob! Top secret.",
      sentAt: "2026-12-06T10:00:00.000Z",
    });

    // Server only sees ciphertext envelopes, never plaintext
    assert.ok(
      enc1.envelopes.every((e) => !e.body.includes("Top secret"))
    );

    // Bob decrypts
    const dec1 = await bob.decryptEnvelopes(
      "user-alice",
      enc1.senderDeviceId,
      enc1.envelopes
    );
    assert.equal(dec1.kind, "text");
    if (dec1.kind === "text") {
      assert.equal(dec1.text, "Hello Bob! Top secret.");
    }

    // Alice can also decrypt her own self-envelope
    const selfDec1 = await alice.decryptEnvelopes(
      "user-alice",
      enc1.senderDeviceId,
      enc1.envelopes
    );
    assert.equal(selfDec1.kind, "text");
    if (selfDec1.kind === "text") {
      assert.equal(selfDec1.text, "Hello Bob! Top secret.");
    }

    // 2. Bob replies (Double Ratchet WhisperMessage)
    const enc2 = await bob.encryptPairwisePayload(["user-alice"], {
      kind: "text",
      text: "Got it Alice, ratcheting forward!",
      sentAt: "2026-12-06T10:01:00.000Z",
    });
    const dec2 = await alice.decryptEnvelopes(
      "user-bob",
      enc2.senderDeviceId,
      enc2.envelopes
    );
    assert.equal(dec2.kind, "text");
    if (dec2.kind === "text") {
      assert.equal(dec2.text, "Got it Alice, ratcheting forward!");
    }

    // 3. Safety numbers match symmetrically
    const snAlice = await alice.computeSafetyNumberForUser("user-bob");
    const snBob = await bob.computeSafetyNumberForUser("user-alice");
    assert.ok(snAlice && snAlice.length >= 30);
    assert.equal(snAlice, snBob);
  });

  it("rotates group sender keys on member removal so removed members cannot decrypt future messages", async () => {
    const bus = createInMemoryServerE2eeBus();
    const alice = new E2eeManager("user-alice", {
      store: new CallinkSignalStore("user-alice", new MemoryKeyValueAdapter()),
      api: bus.makeApi("user-alice"),
    });
    const bob = new E2eeManager("user-bob", {
      store: new CallinkSignalStore("user-bob", new MemoryKeyValueAdapter()),
      api: bus.makeApi("user-bob"),
    });
    const charlie = new E2eeManager("user-charlie", {
      store: new CallinkSignalStore("user-charlie", new MemoryKeyValueAdapter()),
      api: bus.makeApi("user-charlie"),
    });

    await alice.ensureInitialized();
    await bob.ensureInitialized();
    await charlie.ensureInitialized();

    // Alice sends first group message to Bob & Charlie
    const g1 = await alice.encryptGroupPayload(
      "group-1",
      ["user-bob", "user-charlie"],
      {
        kind: "text",
        text: "Welcome team",
        sentAt: "2026-12-06T10:00:00.000Z",
      }
    );
    assert.ok(g1.distributionEnvelopes);

    // Bob & Charlie process sender key distribution
    await bob.decryptEnvelopes(
      "user-alice",
      g1.senderDeviceId,
      g1.distributionEnvelopes
    );
    await charlie.decryptEnvelopes(
      "user-alice",
      g1.senderDeviceId,
      g1.distributionEnvelopes
    );

    const bobMsg1 = await bob.decryptEnvelopes(
      "user-alice",
      g1.senderDeviceId,
      g1.envelopes
    );
    const charlieMsg1 = await charlie.decryptEnvelopes(
      "user-alice",
      g1.senderDeviceId,
      g1.envelopes
    );
    assert.equal(bobMsg1.kind === "text" && bobMsg1.text, "Welcome team");
    assert.equal(charlieMsg1.kind === "text" && charlieMsg1.text, "Welcome team");

    // Charlie is removed -> Alice rotates group sender key
    await alice.rotateGroupSenderKey("group-1");

    const g2 = await alice.encryptGroupPayload("group-1", ["user-bob"], {
      kind: "text",
      text: "Secret after Charlie removed",
      sentAt: "2026-12-06T10:05:00.000Z",
    });
    assert.ok(g2.distributionEnvelopes);

    // Bob receives new sender key and decrypts
    await bob.decryptEnvelopes(
      "user-alice",
      g2.senderDeviceId,
      g2.distributionEnvelopes
    );
    const bobMsg2 = await bob.decryptEnvelopes(
      "user-alice",
      g2.senderDeviceId,
      g2.envelopes
    );
    assert.equal(
      bobMsg2.kind === "text" && bobMsg2.text,
      "Secret after Charlie removed"
    );

    // Charlie tries to decrypt g2 (even if Charlie intercepted the group ciphertext) -> MUST FAIL
    await assert.rejects(
      () =>
        charlie.decryptEnvelopes(
          "user-alice",
          g2.senderDeviceId,
          [
            {
              recipientUserId: "user-charlie",
              recipientDeviceId: charlie.getCurrentDeviceId()!,
              type: g2.envelopes[0].type,
              body: g2.envelopes[0].body,
            },
          ]
        ),
      /Missing group sender key/
    );
  });

  it("encrypts/decrypts media with AES-256-GCM and rejects tampered ciphertext", async () => {
    const original = new TextEncoder().encode("Binary image bytes 12345").buffer;
    const enc = await encryptMediaBytes(original);
    const dec = await decryptMediaArrayBuffer(
      enc.ciphertext,
      enc.keyBase64,
      enc.ivBase64,
      enc.sha256Base64
    );
    assert.equal(
      new TextDecoder().decode(dec),
      "Binary image bytes 12345"
    );

    // Tamper 1 byte
    const tampered = enc.ciphertext.slice(0);
    new Uint8Array(tampered)[0] ^= 0xff;
    await assert.rejects(
      () =>
        decryptMediaArrayBuffer(
          tampered,
          enc.keyBase64,
          enc.ivBase64,
          enc.sha256Base64
        ),
      /SHA-256 mismatch/
    );
  });

  it("excludes revoked devices from future encrypted messages", async () => {
    const bus = createInMemoryServerE2eeBus();
    const alice = new E2eeManager("user-alice", {
      store: new CallinkSignalStore("user-alice", new MemoryKeyValueAdapter()),
      api: bus.makeApi("user-alice"),
    });
    const bob = new E2eeManager("user-bob", {
      store: new CallinkSignalStore("user-bob", new MemoryKeyValueAdapter()),
      api: bus.makeApi("user-bob"),
    });

    await alice.ensureInitialized();
    const bobDev = await bob.ensureInitialized();

    await bob.revokeDeviceById(bobDev);
    await alice.handleDeviceRevoked("user-bob", bobDev);

    await assert.rejects(
      () =>
        alice.encryptPairwisePayload(["user-bob"], {
          kind: "text",
          text: "Should not encrypt for revoked-only user",
          sentAt: new Date().toISOString(),
        }),
      /No active encryption devices/
    );
  });

  it("recovers automatically by generating a new identity when stored deviceId is revoked", async () => {
    const bus = createInMemoryServerE2eeBus();
    const sharedAdapter = new MemoryKeyValueAdapter();
    const bob1 = new E2eeManager("user-bob", {
      store: new CallinkSignalStore("user-bob", sharedAdapter),
      api: bus.makeApi("user-bob"),
    });
    const firstDevId = await bob1.ensureInitialized();
    await bob1.revokeDeviceById(firstDevId);

    const bob2 = new E2eeManager("user-bob", {
      store: new CallinkSignalStore("user-bob", sharedAdapter),
      api: bus.makeApi("user-bob"),
    });
    const secondDevId = await bob2.ensureInitialized();
    assert.notEqual(secondDevId, firstDevId);
  });
});
