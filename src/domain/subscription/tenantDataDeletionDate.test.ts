import { describe, expect, it } from "vitest";
import type { TenantSubscription } from "../entity/TenantSubscription.js";
import { tenantDataDeletionDate } from "./tenantDataDeletionDate.js";

const base: TenantSubscription = {
  tenantId: "tenant-1",
  planCode: "standard",
  status: "active",
  stripeCustomerId: "cus_1",
  stripeSubscriptionId: "sub_1",
  currentPeriodStart: null,
  currentPeriodEnd: new Date("2026-06-01T00:00:00.000Z"),
  cancelAtPeriodEnd: false,
  startedAt: null,
  endedAt: null,
  dataDeletedAt: null,
};

describe("tenantDataDeletionDate", () => {
  it.each<{
    name: string;
    subscription: TenantSubscription | null;
    expected: string | null;
  }>([
    {
      name: "no subscription has no deletion date",
      subscription: null,
      expected: null,
    },
    {
      name: "active without cancellation has no deletion date",
      subscription: base,
      expected: null,
    },
    {
      name: "cancellation at period end is 90 days after the period end",
      subscription: { ...base, cancelAtPeriodEnd: true },
      expected: "2026-08-30T00:00:00.000Z",
    },
    {
      name: "cancellation without a period end has no deletion date",
      subscription: {
        ...base,
        cancelAtPeriodEnd: true,
        currentPeriodEnd: null,
      },
      expected: null,
    },
    {
      name: "ended is 90 days after endedAt",
      subscription: {
        ...base,
        status: "ended",
        endedAt: new Date("2026-03-31T23:59:59.999Z"),
      },
      expected: "2026-06-29T23:59:59.999Z",
    },
    {
      name: "endedAt takes precedence over the period end",
      subscription: {
        ...base,
        status: "ended",
        cancelAtPeriodEnd: true,
        endedAt: new Date("2026-02-01T00:00:00.000Z"),
      },
      expected: "2026-05-02T00:00:00.000Z",
    },
  ])("$name", ({ subscription, expected }) => {
    expect(tenantDataDeletionDate(subscription)?.toISOString() ?? null).toBe(
      expected,
    );
  });
});
