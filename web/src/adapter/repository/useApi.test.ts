import { afterEach, expect, it, vi } from "vitest";
import { paymentRequiredReason } from "./apiFailure";
import { createDocument, redirectUnauthorized } from "./useApi";

afterEach(() => vi.unstubAllGlobals());
it("preserves the daily limit message when document registration is rejected", async () => {
  const message =
    "1日の利用上限に達しました。2026年12月31日 09:00（日本時間）以降に利用できます。";
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ error: message }), { status: 429 }),
      ),
  );
  expect(await createDocument("{}")).toEqual({
    ok: false,
    status: 429,
    message,
  });
});

it("shows the payment notice when document registration is stopped for payment", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: "Payment required" }), {
        status: 402,
      }),
    ),
  );
  expect(await createDocument("{}")).toEqual({
    ok: false,
    status: 402,
    message: paymentRequiredReason,
  });
});

it("redirects only unauthorized responses", () => {
  const location = { pathname: "/users", search: "", href: "" };
  vi.stubGlobal("window", { location });
  expect(redirectUnauthorized(200)).toBe(false);
  expect(redirectUnauthorized(429)).toBe(false);
  expect(redirectUnauthorized(401)).toBe(true);
  expect(location.href).toBe("/login?next=%2Fusers");
});

it("returns an empty message for unauthorized document registration", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(new Response(null, { status: 401 })),
  );
  expect(await createDocument("{}")).toEqual({
    ok: false,
    status: 401,
    message: "",
  });
});
