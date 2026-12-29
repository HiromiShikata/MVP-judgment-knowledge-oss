import { describe, expect, it } from "vitest";
import { AesGcmSecretCipher } from "./AesGcmSecretCipher.js";

const key = Buffer.alloc(32, 7).toString("base64");
const otherKey = Buffer.alloc(32, 8).toString("base64");

describe("AesGcmSecretCipher", () => {
  it.each<{ name: string; plainText: string }>([
    { name: "ascii", plainText: "secret-value" },
    { name: "japanese text", plainText: "シークレット値" },
    { name: "empty text", plainText: "" },
  ])("round trips $name", async ({ plainText }) => {
    const cipher = new AesGcmSecretCipher(key);
    expect(await cipher.decrypt(await cipher.encrypt(plainText))).toBe(
      plainText,
    );
  });

  it("uses a random IV, so the same plain text encrypts differently", async () => {
    const cipher = new AesGcmSecretCipher(key);
    const first = await cipher.encrypt("same");
    const second = await cipher.encrypt("same");
    expect(first).not.toBe(second);
    expect(first.split(".")[0]).not.toBe(second.split(".")[0]);
  });

  it.each<{ name: string; cipherText: string }>([
    { name: "a value encrypted with another key", cipherText: "" },
    { name: "a tampered cipher part", cipherText: "tampered" },
  ])("rejects $name", async ({ cipherText }) => {
    const cipher = new AesGcmSecretCipher(key);
    const other = new AesGcmSecretCipher(otherKey);
    const value =
      cipherText === ""
        ? await other.encrypt("x")
        : `${(await cipher.encrypt("x")).split(".")[0]}.AAAA`;
    await expect(cipher.decrypt(value)).rejects.toThrow();
  });

  it.each<{ name: string; base64Key: string }>([
    {
      name: "a key of 16 bytes",
      base64Key: Buffer.alloc(16).toString("base64"),
    },
    { name: "a value that is not base64", base64Key: "%%%not-base64%%%" },
  ])("refuses $name", ({ base64Key }) => {
    expect(() => new AesGcmSecretCipher(base64Key)).toThrow(
      "SECRET_ENCRYPTION_KEY",
    );
  });
});
