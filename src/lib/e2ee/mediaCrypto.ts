import { arrayBufferToBase64, base64ToArrayBuffer } from "./encoding";

export type EncryptedMediaResult = {
  encryptedBlob: Blob;
  keyBase64: string;
  ivBase64: string;
  sha256Base64: string;
};

export async function encryptMediaBytes(
  plaintextBuffer: ArrayBuffer
): Promise<{
  ciphertext: ArrayBuffer;
  keyBase64: string;
  ivBase64: string;
  sha256Base64: string;
}> {
  const subtle = globalThis.crypto.subtle;
  const key = await subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"]
  );
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    plaintextBuffer
  );
  const rawKey = await subtle.exportKey("raw", key);
  const digest = await subtle.digest("SHA-256", ciphertext);

  return {
    ciphertext,
    keyBase64: arrayBufferToBase64(rawKey),
    ivBase64: arrayBufferToBase64(iv.buffer),
    sha256Base64: arrayBufferToBase64(digest),
  };
}

export async function encryptMediaBlob(
  blob: Blob
): Promise<EncryptedMediaResult> {
  const buffer = await blob.arrayBuffer();
  const { ciphertext, keyBase64, ivBase64, sha256Base64 } =
    await encryptMediaBytes(buffer);
  return {
    encryptedBlob: new Blob([ciphertext], { type: "application/octet-stream" }),
    keyBase64,
    ivBase64,
    sha256Base64,
  };
}

export async function decryptMediaArrayBuffer(
  ciphertext: ArrayBuffer,
  keyBase64: string,
  ivBase64: string,
  expectedSha256Base64?: string
): Promise<ArrayBuffer> {
  const subtle = globalThis.crypto.subtle;

  if (expectedSha256Base64) {
    const digest = await subtle.digest("SHA-256", ciphertext);
    const actual = arrayBufferToBase64(digest);
    if (actual !== expectedSha256Base64) {
      throw new Error("Encrypted media integrity check failed (SHA-256 mismatch)");
    }
  }

  const rawKey = base64ToArrayBuffer(keyBase64);
  const iv = new Uint8Array(base64ToArrayBuffer(ivBase64));
  const cryptoKey = await subtle.importKey(
    "raw",
    rawKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"]
  );

  return subtle.decrypt({ name: "AES-GCM", iv }, cryptoKey, ciphertext);
}
