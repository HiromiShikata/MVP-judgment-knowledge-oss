import { describe, expect, it } from "vitest";
import { judgmentDecidedOnFromInstant } from "./judgmentDecidedOnFromInstant.js";

describe("judgmentDecidedOnFromInstant", () => {
  it.each([
    ["2026-12-30T14:59:59Z", "2026-12-30"],
    ["2026-12-30T15:00:00Z", "2026-12-31"],
    ["2026-12-31T23:30:00Z", "2027-01-01"],
    ["2026-01-01T00:00:00Z", "2026-01-01"],
    ["2026-06-30T14:59:59.999Z", "2026-06-30"],
    ["2026-06-30T15:00:00.000Z", "2026-07-01"],
  ])("returns the JST calendar date for %s", (instant, expected) => {
    expect(judgmentDecidedOnFromInstant(new Date(instant))).toBe(expected);
  });
});
