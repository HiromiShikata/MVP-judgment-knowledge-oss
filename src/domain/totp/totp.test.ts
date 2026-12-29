import { describe, expect, it } from "vitest";
import {
  decodeBase32,
  encodeBase32,
  generateTotpCode,
  matchTotpTimeStep,
  timeStepOf,
  totpOtpauthUrl,
} from "./totp.js";

const rfcSecret = new TextEncoder().encode("12345678901234567890");

describe("TOTP RFC 6238 SHA-1 test vectors", () => {
  it.each([
    { epochSeconds: 59, expected: "94287082" },
    { epochSeconds: 1111111109, expected: "07081804" },
    { epochSeconds: 1111111111, expected: "14050471" },
    { epochSeconds: 1234567890, expected: "89005924" },
    { epochSeconds: 2000000000, expected: "69279037" },
    { epochSeconds: 20000000000, expected: "65353130" },
  ])(
    "produces $expected at epoch second $epochSeconds with 8 digits",
    async ({ epochSeconds, expected }) => {
      const code = await generateTotpCode({
        secret: rfcSecret,
        timeStep: timeStepOf(epochSeconds * 1000),
        digits: 8,
      });
      expect(code).toBe(expected);
    },
  );
});

describe("base32 encoding", () => {
  it.each([
    { text: "", bytes: [] },
    { text: "MY", bytes: [102] },
    { text: "MZXW6===", bytes: [102, 111, 111] },
    {
      text: "JBSWY3DPEHPK3PXP",
      bytes: [72, 101, 108, 108, 111, 33, 222, 173, 190, 239],
    },
  ])("round-trips $text", ({ text, bytes }) => {
    const encoded = encodeBase32(Uint8Array.from(bytes));
    expect(encoded).toBe(text.replace(/=+$/, ""));
    expect(Array.from(decodeBase32(encoded))).toEqual(bytes);
  });
});

describe("matchTotpTimeStep window", () => {
  const epochMillis = 1111111111 * 1000;
  const current = timeStepOf(epochMillis);
  it.each([
    { label: "current step", driftSteps: 0, matched: true },
    { label: "one step earlier", driftSteps: -1, matched: true },
    { label: "one step later", driftSteps: 1, matched: true },
    { label: "two steps earlier", driftSteps: -2, matched: false },
    { label: "two steps later", driftSteps: 2, matched: false },
  ])("$label accepted: $matched", async ({ driftSteps, matched }) => {
    const code = await generateTotpCode({
      secret: rfcSecret,
      timeStep: current + driftSteps,
      digits: 6,
    });
    const step = await matchTotpTimeStep({
      secret: rfcSecret,
      epochMillis,
      code,
    });
    expect(step).toBe(matched ? current + driftSteps : null);
  });
  it("rejects a code of another secret", async () => {
    const code = await generateTotpCode({
      secret: new TextEncoder().encode("another-secret-value"),
      timeStep: current,
      digits: 6,
    });
    expect(
      await matchTotpTimeStep({ secret: rfcSecret, epochMillis, code }),
    ).toBeNull();
  });
});

describe("totpOtpauthUrl", () => {
  it("builds a SHA-1, 6 digit, 30 second otpauth link", () => {
    expect(
      totpOtpauthUrl({
        issuer: "Judgment",
        accountName: "user@example.com",
        secretBase32: "JBSWY3DPEHPK3PXP",
      }),
    ).toBe(
      "otpauth://totp/Judgment%3Auser%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=Judgment&algorithm=SHA1&digits=6&period=30",
    );
  });
});
