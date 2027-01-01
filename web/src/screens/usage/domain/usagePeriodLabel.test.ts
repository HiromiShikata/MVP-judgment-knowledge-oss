import { describe, expect, it } from "vitest";
import { usagePeriodLabel } from "./usagePeriodLabel";

describe("usagePeriodLabel", () => {
  it.each([
    {
      periodStart: "2026-12-01T00:00:00.000Z",
      expected: "2026年12月の利用量",
    },
    {
      periodStart: "2026-11-30T15:00:00.000Z",
      expected: "2026年12月の利用量",
    },
    {
      periodStart: "2027-01-01T00:00:00.000Z",
      expected: "2027年1月の利用量",
    },
  ])(
    "labels $periodStart (UTC period start) as $expected",
    ({ periodStart, expected }) => {
      expect(usagePeriodLabel(periodStart)).toBe(expected);
    },
  );
});
