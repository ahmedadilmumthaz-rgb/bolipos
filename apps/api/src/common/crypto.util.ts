import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

const ALGO = "aes-256-gcm";
const PREFIX = "enc:v1:";

/**
 * Validates that the key is exactly 64 hexadecimal characters (32 bytes).
 */
export function isValidEncryptionKey(key?: string | null): boolean {
  return !!key && /^[0-9a-fA-F]{64}$/.test(key);
}

/**
 * Returns the encryption key as a 32-byte buffer, failing safely if the
 * ENCRYPTION_KEY env var is missing or not exactly 64 hex chars.
 */
export function getEncryptionKey(): Buffer {
  const key = process.env.ENCRYPTION_KEY;
  if (!isValidEncryptionKey(key)) {
    throw new Error("ENCRYPTION_KEY is not configured or invalid (must be 64 hex characters / 32 bytes)");
  }
  return Buffer.from(key as string, "hex");
}

export function isEncrypted(value?: string | null): boolean {
  return !!value && value.startsWith(PREFIX);
}

/**
 * AES-256-GCM encryption with a unique 12-byte nonce and authentication tag
 * per operation. Output format: enc:v1:<ivHex>:<tagHex>:<ciphertextHex>.
 */
export function encryptSecret(plain: string): string {
  if (plain == null || plain === "") throw new Error("Cannot encrypt an empty secret");
  const key = getEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGO, key, iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString("hex")}:${tag.toString("hex")}:${enc.toString("hex")}`;
}

/**
 * Decrypts a value. Values without the `enc:v1:` prefix are treated as legacy
 * plaintext and returned unchanged (for backward-compatible migration).
 * Throws on corrupt ciphertext, tag mismatch, or a missing/invalid key.
 */
export function decryptSecret(value?: string | null): string | null {
  if (value == null || value === "") return null;
  if (!isEncrypted(value)) return value;
  const key = getEncryptionKey();
  const parts = value.slice(PREFIX.length).split(":");
  if (parts.length !== 3) throw new Error("Invalid encrypted credential format");
  const [ivHex, tagHex, ctHex] = parts;
  const decipher = createDecipheriv(ALGO, key, Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  const dec = Buffer.concat([decipher.update(Buffer.from(ctHex, "hex")), decipher.final()]);
  return dec.toString("utf8");
}
