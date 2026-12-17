import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// Field-level encryption for SIN and bank account numbers (AES-256-GCM).
// Stored format: "v1.<iv>.<authTag>.<ciphertext>" (base64url parts).
// The version prefix lets us rotate keys later without a big-bang migration.

const VERSION = "v1";

function loadKey(keyBase64: string | undefined): Buffer {
  if (!keyBase64) throw new Error("FIELD_ENCRYPTION_KEY is not set");
  const key = Buffer.from(keyBase64, "base64");
  if (key.length !== 32) throw new Error("FIELD_ENCRYPTION_KEY must be 32 bytes (base64)");
  return key;
}

export function encryptField(
  plaintext: string,
  keyBase64: string | undefined = process.env["FIELD_ENCRYPTION_KEY"],
): string {
  const key = loadKey(keyBase64);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv, tag, ciphertext].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(".");
}

export function decryptField(
  stored: string,
  keyBase64: string | undefined = process.env["FIELD_ENCRYPTION_KEY"],
): string {
  const [version, iv, tag, ciphertext] = stored.split(".");
  if (version !== VERSION || !iv || !tag || !ciphertext) throw new Error("Unrecognized encrypted field format");
  const decipher = createDecipheriv("aes-256-gcm", loadKey(keyBase64), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final()]).toString("utf8");
}

/** For display and audit logs: "•••••6789". Never log the full value. */
export function maskLast4(value: string): string {
  const digits = value.replace(/\D/g, "");
  return `•••••${digits.slice(-4)}`;
}
