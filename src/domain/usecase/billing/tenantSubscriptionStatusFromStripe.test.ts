import { describe, expect, it } from "vitest";
import type { StripeSubscriptionStatus } from "../adapter-interface/paidSaasPorts.js";
import { tenantSubscriptionStatusFromStripe } from "./tenantSubscriptionStatusFromStripe.js";

describe("tenantSubscriptionStatusFromStripe", () => {
  it.each<{
    stripeStatus: StripeSubscriptionStatus;
    expected: ReturnType<typeof tenantSubscriptionStatusFromStripe>;
  }>([
    { stripeStatus: "active", expected: "active" },
    { stripeStatus: "trialing", expected: "active" },
    { stripeStatus: "past_due", expected: "paymentFailed" },
    { stripeStatus: "unpaid", expected: "paymentFailed" },
    { stripeStatus: "incomplete", expected: "paymentFailed" },
    { stripeStatus: "paused", expected: "paymentFailed" },
    { stripeStatus: "canceled", expected: "ended" },
    { stripeStatus: "incomplete_expired", expected: "pendingPayment" },
  ])("maps Stripe $stripeStatus to $expected", ({ stripeStatus, expected }) => {
    expect(tenantSubscriptionStatusFromStripe(stripeStatus)).toBe(expected);
  });
});
