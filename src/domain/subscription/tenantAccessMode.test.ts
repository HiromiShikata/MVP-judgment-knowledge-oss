import { describe, expect, it } from "vitest";
import type { TenantSubscription } from "../entity/TenantSubscription.js";
import { type TenantAccessMode, tenantAccessMode } from "./tenantAccessMode.js";

const now = new Date("2026-06-01T00:00:00.000Z");
const subscription = (
  overrides: Partial<TenantSubscription>,
): TenantSubscription => ({
  tenantId: "tenant-1",
  planCode: "standard",
  status: "active",
  stripeCustomerId: "cus_1",
  stripeSubscriptionId: "sub_1",
  currentPeriodStart: new Date("2026-05-01T00:00:00.000Z"),
  currentPeriodEnd: new Date("2026-06-01T00:00:00.000Z"),
  cancelAtPeriodEnd: false,
  startedAt: new Date("2026-01-01T00:00:00.000Z"),
  endedAt: null,
  dataDeletedAt: null,
  ...overrides,
});

describe("tenantAccessMode", () => {
  it.each<{
    name: string;
    subscription: TenantSubscription | null;
    expected: TenantAccessMode;
  }>([
    {
      name: "no subscription row keeps full access",
      subscription: null,
      expected: "full",
    },
    {
      name: "active keeps full access",
      subscription: subscription({}),
      expected: "full",
    },
    {
      name: "active with cancel at period end before the period end keeps full access",
      subscription: subscription({
        cancelAtPeriodEnd: true,
        currentPeriodEnd: new Date("2026-06-01T00:00:01.000Z"),
      }),
      expected: "full",
    },
    {
      name: "active with cancel at period end exactly at the period end is export only",
      subscription: subscription({
        cancelAtPeriodEnd: true,
        currentPeriodEnd: new Date("2026-06-01T00:00:00.000Z"),
      }),
      expected: "exportOnly",
    },
    {
      name: "active with cancel at period end after the period end is export only",
      subscription: subscription({
        cancelAtPeriodEnd: true,
        currentPeriodEnd: new Date("2026-05-31T23:59:59.000Z"),
      }),
      expected: "exportOnly",
    },
    {
      name: "pending payment requires payment",
      subscription: subscription({
        status: "pendingPayment",
        stripeSubscriptionId: null,
      }),
      expected: "paymentRequired",
    },
    {
      name: "payment failed requires payment",
      subscription: subscription({ status: "paymentFailed" }),
      expected: "paymentRequired",
    },
    {
      name: "ended is export only",
      subscription: subscription({
        status: "ended",
        endedAt: new Date("2026-05-20T00:00:00.000Z"),
      }),
      expected: "exportOnly",
    },
    {
      name: "data deleted is deleted even when ended",
      subscription: subscription({
        status: "ended",
        endedAt: new Date("2026-01-01T00:00:00.000Z"),
        dataDeletedAt: new Date("2026-05-01T00:00:00.000Z"),
      }),
      expected: "deleted",
    },
  ])("$name", ({ subscription: input, expected }) => {
    expect(tenantAccessMode(input, now)).toBe(expected);
  });
});
