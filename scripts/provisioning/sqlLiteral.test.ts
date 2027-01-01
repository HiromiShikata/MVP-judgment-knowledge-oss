import { describe, expect, it } from "vitest";
import { toSqlLiteral } from "./sqlLiteral";

describe("toSqlLiteral", () => {
  it.each([
    ["O'Reilly", "'O''Reilly'"],
    ["plain", "'plain'"],
    [42, "42"],
    [true, "1"],
    [false, "0"],
    [null, "NULL"],
  ])("renders %j as %j", (value, expected) => {
    expect(toSqlLiteral(value)).toBe(expected);
  });

  it("rejects NUL bytes in strings", () => {
    expect(() => toSqlLiteral("before\0after")).toThrow();
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    "rejects non-finite number %s",
    (value) => {
      expect(() => toSqlLiteral(value)).toThrow();
    },
  );
});
