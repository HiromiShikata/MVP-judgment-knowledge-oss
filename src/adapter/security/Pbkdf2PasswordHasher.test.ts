import { describe, expect, it, vi } from "vitest";
import {
  PBKDF2_ITERATIONS,
  Pbkdf2PasswordHasher,
  timingSafeEqualBytes,
} from "./Pbkdf2PasswordHasher.js";

const KNOWN_STORED =
  "AAECAwQFBgcICQoLDA0ODw==.yNEi7NuUd81IprF1DFmFwLiwUVjQQNIFF8zbSYZd5DY=";
const TEST_PBKDF2_ITERATIONS = 1000;

describe("timingSafeEqualBytes", () => {
  it("reports equality of byte sequences", () => {
    const cases = [
      { name: "identical", left: [1, 2, 3], right: [1, 2, 3], expected: true },
      { name: "empty", left: [], right: [], expected: true },
      {
        name: "differs in the first byte",
        left: [9, 2, 3],
        right: [1, 2, 3],
        expected: false,
      },
      {
        name: "differs in the last byte",
        left: [1, 2, 3],
        right: [1, 2, 4],
        expected: false,
      },
      { name: "shorter", left: [1, 2], right: [1, 2, 3], expected: false },
      { name: "longer", left: [1, 2, 3], right: [1, 2], expected: false },
    ];
    for (const { name, left, right, expected } of cases)
      expect({
        name,
        result: timingSafeEqualBytes(
          Uint8Array.from(left),
          Uint8Array.from(right),
        ),
      }).toEqual({ name, result: expected });
  });
});

describe("Pbkdf2PasswordHasher", () => {
  it("uses 100000 PBKDF2 iterations", () => {
    expect(PBKDF2_ITERATIONS).toBe(100000);
  });

  it("hashes and verifies passwords without the Node Buffer global", async () => {
    vi.stubGlobal("Buffer", undefined);
    try {
      const hasher = new Pbkdf2PasswordHasher(TEST_PBKDF2_ITERATIONS);
      const stored = await hasher.hash("example-password-1234");
      expect(stored).toMatch(/^[A-Za-z0-9+/]+={0,2}\.[A-Za-z0-9+/]+={0,2}$/);
      await expect(
        hasher.verify("example-password-1234", stored),
      ).resolves.toBe(true);
      await expect(hasher.verify("wrong-password-1234", stored)).resolves.toBe(
        false,
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("verifies stored hashes generated before removing the Node Buffer global", async () => {
    vi.stubGlobal("Buffer", undefined);
    try {
      await expect(
        new Pbkdf2PasswordHasher().verify(
          "example-password-1234",
          "WCEt631zUGmsrRotrF+d8g==.qLEbq+q1U8PmG7qecIIdTer/hL9ncBgSV3J0NumNh84=",
        ),
      ).resolves.toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("hashes to a 16-byte salt and a 32-byte key that an independent PBKDF2 computation produces", async () => {
    const salt = Uint8Array.from({ length: 16 }, (_, index) => index);
    const spy = vi
      .spyOn(crypto, "getRandomValues")
      .mockImplementation((array) => {
        new Uint8Array(array.buffer, array.byteOffset, array.byteLength).set(
          salt,
        );
        return array;
      });
    try {
      const stored = await new Pbkdf2PasswordHasher().hash(
        "correct horse battery",
      );
      const [saltText, hashText] = stored.split(".");
      expect(Buffer.from(saltText, "base64").length).toBe(16);
      expect(Buffer.from(hashText, "base64").length).toBe(32);
      expect(stored).toBe(KNOWN_STORED);
    } finally {
      spy.mockRestore();
    }
  });

  it("accepts the password for a stored value computed by an independent PBKDF2 implementation", async () => {
    const hasher = new Pbkdf2PasswordHasher();
    expect(await hasher.verify("correct horse battery", KNOWN_STORED)).toBe(
      true,
    );
  });

  it("rejects a different password for a stored value computed by an independent PBKDF2 implementation", async () => {
    const hasher = new Pbkdf2PasswordHasher();
    expect(await hasher.verify("correct horse batterY", KNOWN_STORED)).toBe(
      false,
    );
  });

  it("rejects stored values that cannot be split into salt and hash", async () => {
    const hasher = new Pbkdf2PasswordHasher();
    const cases = [
      { name: "empty stored value", encoded: "", expected: false },
      { name: "no separator", encoded: "not-a-stored-hash", expected: false },
      { name: "empty salt", encoded: ".aGFzaA==", expected: false },
    ];
    for (const { name, encoded, expected } of cases)
      expect({
        name,
        result: await hasher.verify("correct horse battery", encoded),
      }).toEqual({ name, result: expected });
  });
});
