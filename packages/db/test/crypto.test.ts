import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decryptField, encryptField, maskLast4 } from "../src/crypto";

const key = randomBytes(32).toString("base64");

describe("field encryption", () => {
  it("round-trips a SIN", () => {
    const enc = encryptField("046 454 286", key);
    expect(enc).not.toContain("046");
    expect(decryptField(enc, key)).toBe("046 454 286");
  });

  it("uses a fresh IV each time", () => {
    expect(encryptField("123", key)).not.toBe(encryptField("123", key));
  });

  it("rejects tampered ciphertext", () => {
    const enc = encryptField("12345678", key);
    const parts = enc.split(".");
    parts[3] = Buffer.from("tampered!").toString("base64url");
    expect(() => decryptField(parts.join("."), key)).toThrow();
  });

  it("rejects the wrong key", () => {
    const enc = encryptField("12345678", key);
    expect(() => decryptField(enc, randomBytes(32).toString("base64"))).toThrow();
  });

  it("masks to last 4 digits", () => {
    expect(maskLast4("046-454-286")).toBe("•••••4286");
  });
});
