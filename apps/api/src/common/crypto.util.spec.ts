import { encryptSecret, decryptSecret, isEncrypted, isValidEncryptionKey } from "./crypto.util";

const VALID_KEY = "ab".repeat(32); // 64 hex chars

describe("crypto.util", () => {
  beforeEach(() => {
    process.env.ENCRYPTION_KEY = VALID_KEY;
  });
  afterEach(() => {
    delete process.env.ENCRYPTION_KEY;
  });

  it("validates a 64-hex key", () => {
    expect(isValidEncryptionKey(VALID_KEY)).toBe(true);
    expect(isValidEncryptionKey("abc")).toBe(false);
    expect(isValidEncryptionKey("g".repeat(64))).toBe(false);
    expect(isValidEncryptionKey(null)).toBe(false);
    expect(isValidEncryptionKey(undefined)).toBe(false);
  });

  it("encrypts and decrypts round-trip", () => {
    const secret = "super-secret-api-key";
    const enc = encryptSecret(secret);
    expect(isEncrypted(enc)).toBe(true);
    expect(enc).not.toContain(secret);
    expect(decryptSecret(enc)).toBe(secret);
  });

  it("uses a unique nonce per encryption", () => {
    expect(encryptSecret("same")).not.toBe(encryptSecret("same"));
  });

  it("treats non-prefixed values as legacy plaintext", () => {
    expect(decryptSecret("legacy-plaintext")).toBe("legacy-plaintext");
  });

  it("returns null for empty values", () => {
    expect(decryptSecret(null)).toBeNull();
    expect(decryptSecret("")).toBeNull();
  });

  it("throws when the encryption key is missing", () => {
    delete process.env.ENCRYPTION_KEY;
    expect(() => encryptSecret("x")).toThrow(/ENCRYPTION_KEY/);
  });

  it("throws on malformed ciphertext", () => {
    expect(() => decryptSecret("enc:v1:abc")).toThrow(/Invalid encrypted credential format/);
  });

  it("throws on authentication-tag mismatch", () => {
    const enc = encryptSecret("x");
    const [, iv, tag, ct] = enc.split(":");
    const badTag = (parseInt(tag, 16) ^ 0xffff).toString(16).padStart(32, "0");
    expect(() => decryptSecret(`enc:v1:${iv}:${badTag}:${ct}`)).toThrow();
  });
});
