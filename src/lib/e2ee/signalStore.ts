import {
  Direction,
  type KeyPairType,
  type SessionRecordType,
  type StorageType,
} from "@privacyresearch/libsignal-protocol-typescript";
import { arrayBufferToBase64, base64ToArrayBuffer } from "./encoding";

interface KeyValueAdapter {
  get<T = unknown>(key: string): Promise<T | undefined>;
  set<T = unknown>(key: string, value: T): Promise<void>;
  remove(key: string): Promise<void>;
  keys(): Promise<string[]>;
}

export class MemoryKeyValueAdapter implements KeyValueAdapter {
  private map = new Map<string, unknown>();
  async get<T = unknown>(key: string): Promise<T | undefined> {
    return this.map.get(key) as T | undefined;
  }
  async set<T = unknown>(key: string, value: T): Promise<void> {
    this.map.set(key, value);
  }
  async remove(key: string): Promise<void> {
    this.map.delete(key);
  }
  async keys(): Promise<string[]> {
    return Array.from(this.map.keys());
  }
}

class IndexedDbKeyValueAdapter implements KeyValueAdapter {
  private dbPromise: Promise<IDBDatabase> | null = null;
  private readonly storeName = "kv";

  constructor(private readonly dbName: string) {}

  private getDb(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(this.dbName, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(this.storeName)) {
          db.createObjectStore(this.storeName);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return this.dbPromise;
  }

  async get<T = unknown>(key: string): Promise<T | undefined> {
    const db = await this.getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this.storeName, "readonly");
      const req = tx.objectStore(this.storeName).get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => reject(req.error);
    });
  }

  async set<T = unknown>(key: string, value: T): Promise<void> {
    const db = await this.getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this.storeName, "readwrite");
      tx.objectStore(this.storeName).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async remove(key: string): Promise<void> {
    const db = await this.getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this.storeName, "readwrite");
      tx.objectStore(this.storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async keys(): Promise<string[]> {
    const db = await this.getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this.storeName, "readonly");
      const req = tx.objectStore(this.storeName).getAllKeys();
      req.onsuccess = () => resolve((req.result as IDBValidKey[]).map(String));
      req.onerror = () => reject(req.error);
    });
  }
}

type SerializedKeyPair = { pubKey: string; privKey: string };

function serializeKeyPair(kp: KeyPairType): SerializedKeyPair {
  return {
    pubKey: arrayBufferToBase64(kp.pubKey),
    privKey: arrayBufferToBase64(kp.privKey),
  };
}

function deserializeKeyPair(kp: SerializedKeyPair): KeyPairType {
  return {
    pubKey: base64ToArrayBuffer(kp.pubKey),
    privKey: base64ToArrayBuffer(kp.privKey),
  };
}

export type GroupSenderKeyRecord = {
  senderKeyId: string;
  keyBase64: string;
  createdAt: string;
};

export class CallinkSignalStore implements StorageType {
  private readonly adapter: KeyValueAdapter;

  constructor(userId: string, adapter?: KeyValueAdapter) {
    if (adapter) {
      this.adapter = adapter;
    } else if (typeof indexedDB !== "undefined") {
      this.adapter = new IndexedDbKeyValueAdapter(`callink_e2ee_${userId}`);
    } else {
      this.adapter = new MemoryKeyValueAdapter();
    }
  }

  async getDeviceId(): Promise<number | undefined> {
    return this.adapter.get<number>("meta:deviceId");
  }

  async setDeviceId(deviceId: number): Promise<void> {
    await this.adapter.set("meta:deviceId", deviceId);
  }

  async getNextPreKeyId(): Promise<number> {
    return (await this.adapter.get<number>("meta:nextPreKeyId")) ?? 1;
  }

  async setNextPreKeyId(nextId: number): Promise<void> {
    await this.adapter.set("meta:nextPreKeyId", nextId);
  }

  async getIdentityKeyPair(): Promise<KeyPairType | undefined> {
    const stored = await this.adapter.get<SerializedKeyPair>("identityKey");
    return stored ? deserializeKeyPair(stored) : undefined;
  }

  async setIdentityKeyPair(kp: KeyPairType): Promise<void> {
    await this.adapter.set("identityKey", serializeKeyPair(kp));
  }

  async getLocalRegistrationId(): Promise<number | undefined> {
    return this.adapter.get<number>("registrationId");
  }

  async setLocalRegistrationId(registrationId: number): Promise<void> {
    await this.adapter.set("registrationId", registrationId);
  }

  async isTrustedIdentity(
    identifier: string,
    identityKey: ArrayBuffer,
    _direction: Direction
  ): Promise<boolean> {
    const existing = await this.adapter.get<string>(`identity:${identifier}`);
    if (!existing) return true;
    return existing === arrayBufferToBase64(identityKey);
  }

  async saveIdentity(
    encodedAddress: string,
    publicKey: ArrayBuffer,
    _nonblockingApproval?: boolean
  ): Promise<boolean> {
    const next = arrayBufferToBase64(publicKey);
    const existing = await this.adapter.get<string>(`identity:${encodedAddress}`);
    await this.adapter.set(`identity:${encodedAddress}`, next);
    return Boolean(existing && existing !== next);
  }

  async getRemoteIdentityKey(encodedAddress: string): Promise<string | undefined> {
    return this.adapter.get<string>(`identity:${encodedAddress}`);
  }

  async loadPreKey(keyId: string | number): Promise<KeyPairType | undefined> {
    const stored = await this.adapter.get<SerializedKeyPair>(`preKey:${keyId}`);
    return stored ? deserializeKeyPair(stored) : undefined;
  }

  async storePreKey(keyId: string | number, keyPair: KeyPairType): Promise<void> {
    await this.adapter.set(`preKey:${keyId}`, serializeKeyPair(keyPair));
  }

  async removePreKey(keyId: string | number): Promise<void> {
    await this.adapter.remove(`preKey:${keyId}`);
  }

  async loadSignedPreKey(keyId: string | number): Promise<KeyPairType | undefined> {
    const stored = await this.adapter.get<SerializedKeyPair>(
      `signedPreKey:${keyId}`
    );
    return stored ? deserializeKeyPair(stored) : undefined;
  }

  async storeSignedPreKey(
    keyId: string | number,
    keyPair: KeyPairType
  ): Promise<void> {
    await this.adapter.set(`signedPreKey:${keyId}`, serializeKeyPair(keyPair));
  }

  async removeSignedPreKey(keyId: string | number): Promise<void> {
    await this.adapter.remove(`signedPreKey:${keyId}`);
  }

  async loadSession(
    encodedAddress: string
  ): Promise<SessionRecordType | undefined> {
    return this.adapter.get<SessionRecordType>(`session:${encodedAddress}`);
  }

  async storeSession(
    encodedAddress: string,
    record: SessionRecordType
  ): Promise<void> {
    await this.adapter.set(`session:${encodedAddress}`, record);
  }

  async removeSession(encodedAddress: string): Promise<void> {
    await this.adapter.remove(`session:${encodedAddress}`);
    await this.adapter.remove(`identity:${encodedAddress}`);
  }

  async getKnownDeviceIdsForUser(userId: string): Promise<number[]> {
    const allKeys = await this.adapter.keys();
    const prefix = `session:${userId}.`;
    const ids: number[] = [];
    for (const k of allKeys) {
      if (k.startsWith(prefix)) {
        const num = Number(k.slice(prefix.length));
        if (Number.isInteger(num) && num > 0) {
          ids.push(num);
        }
      }
    }
    return ids;
  }

  async setGroupSenderKey(
    conversationId: string,
    senderUserId: string,
    record: GroupSenderKeyRecord
  ): Promise<void> {
    await this.adapter.set(
      `groupKey:${conversationId}:${senderUserId}:${record.senderKeyId}`,
      record
    );
    await this.adapter.set(
      `groupKeyLatest:${conversationId}:${senderUserId}`,
      record
    );
  }

  async getLatestGroupSenderKey(
    conversationId: string,
    senderUserId: string
  ): Promise<GroupSenderKeyRecord | undefined> {
    return this.adapter.get<GroupSenderKeyRecord>(
      `groupKeyLatest:${conversationId}:${senderUserId}`
    );
  }

  async getGroupSenderKeyById(
    conversationId: string,
    senderUserId: string,
    senderKeyId: string
  ): Promise<GroupSenderKeyRecord | undefined> {
    return this.adapter.get<GroupSenderKeyRecord>(
      `groupKey:${conversationId}:${senderUserId}:${senderKeyId}`
    );
  }

  async clearOutgoingGroupSenderKey(
    conversationId: string,
    myUserId: string
  ): Promise<void> {
    await this.adapter.remove(`groupKeyLatest:${conversationId}:${myUserId}`);
  }

  async getVerifiedFingerprint(remoteUserId: string): Promise<string | undefined> {
    return this.adapter.get<string>(`verified:${remoteUserId}`);
  }

  async setVerifiedFingerprint(
    remoteUserId: string,
    fingerprint: string
  ): Promise<void> {
    await this.adapter.set(`verified:${remoteUserId}`, fingerprint);
  }

  async getCachedPlaintext(messageId: string): Promise<string | undefined> {
    return this.adapter.get<string>(`plain:${messageId}`);
  }

  async setCachedPlaintext(
    messageId: string,
    payloadJson: string
  ): Promise<void> {
    await this.adapter.set(`plain:${messageId}`, payloadJson);
  }
}


export interface CachedPlaintextEntry {
  messageId: string;
  payloadJson: string;
}
