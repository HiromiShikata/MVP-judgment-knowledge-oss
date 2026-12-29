import { describe, expect, it } from "vitest";
import {
  apiFailureMessage,
  paymentRequiredFailure,
  paymentRequiredReason,
  readApiFailure,
} from "./apiFailure";

describe("apiFailureMessage", () => {
  it.each([
    {
      name: "a 402 answer gives the reason in Japanese, never the raw server text",
      status: 402,
      serverMessage: "Payment required",
      fallback: "操作に失敗しました",
      expected: paymentRequiredReason,
    },
    {
      name: "a 402 answer without a body still gives the reason",
      status: 402,
      serverMessage: undefined,
      fallback: "操作に失敗しました",
      expected: paymentRequiredReason,
    },
    {
      name: "another failure shows the server message",
      status: 400,
      serverMessage: "名前が空です",
      fallback: "操作に失敗しました",
      expected: "名前が空です",
    },
    {
      name: "a failure without a server message shows the fallback",
      status: 500,
      serverMessage: undefined,
      fallback: "操作に失敗しました",
      expected: "操作に失敗しました",
    },
  ])("$name", ({ status, serverMessage, fallback, expected }) => {
    expect(apiFailureMessage(status, serverMessage, fallback)).toBe(expected);
  });

  it("never returns the raw payment text", () => {
    expect(paymentRequiredReason).not.toContain("Payment required");
  });
});

describe("paymentRequiredFailure", () => {
  it.each([
    {
      name: "a 402 failure is kept so the payment reason is shown",
      failure: { status: 402, message: paymentRequiredReason },
      expected: { status: 402, message: paymentRequiredReason },
    },
    {
      name: "a 400 failure is not kept for a notice of its own",
      failure: { status: 400, message: "Bad Request" },
      expected: null,
    },
    {
      name: "no failure keeps nothing",
      failure: null,
      expected: null,
    },
  ])("$name", ({ failure, expected }) => {
    expect(paymentRequiredFailure(failure)).toEqual(expected);
  });
});

describe("readApiFailure", () => {
  it("reads the status and the Japanese reason from a 402 response", async () => {
    const response = new Response(
      JSON.stringify({ error: "Payment required" }),
      {
        status: 402,
      },
    );
    expect(await readApiFailure(response, "操作に失敗しました")).toEqual({
      status: 402,
      message: paymentRequiredReason,
    });
  });

  it("reads the server message from a 400 response", async () => {
    const response = new Response(JSON.stringify({ error: "名前が空です" }), {
      status: 400,
    });
    expect(await readApiFailure(response, "操作に失敗しました")).toEqual({
      status: 400,
      message: "名前が空です",
    });
  });

  it("falls back when the body is not JSON", async () => {
    const response = new Response("<html>", { status: 500 });
    expect(await readApiFailure(response, "読み込みに失敗しました")).toEqual({
      status: 500,
      message: "読み込みに失敗しました",
    });
  });
});
