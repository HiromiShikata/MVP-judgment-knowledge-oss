import { describe, expect, it } from "vitest";
import {
  type SubscriptionView,
  subscriptionContractModel,
} from "./subscriptionContract.js";

const view = (
  subscription: SubscriptionView["subscription"],
): SubscriptionView => ({
  subscription,
  plan: null,
  usage: {
    periodStart: "2026-06-01T00:00:00.000Z",
    consultationCount: 0,
    documentExtractionCount: 0,
  },
  accessMode: "full",
  dataDeletionDate: null,
  contactEmail: null,
});

describe("subscriptionContractModel plan choice", () => {
  it.each([
    {
      name: "a tenant with no stored subscription can choose a plan",
      subscription: null,
      expected: true,
    },
    {
      name: "a tenant with a stored subscription cannot choose a plan again",
      subscription: {
        tenantId: "tenant-a",
        planCode: "standard",
        status: "pendingPayment" as const,
        cancelAtPeriodEnd: false,
        currentPeriodStart: null,
        currentPeriodEnd: null,
        startedAt: null,
        endedAt: null,
        dataDeletedAt: null,
      },
      expected: false,
    },
  ])("$name", ({ subscription, expected }) => {
    expect(subscriptionContractModel(view(subscription)).canChoosePlan).toBe(
      expected,
    );
  });
});
