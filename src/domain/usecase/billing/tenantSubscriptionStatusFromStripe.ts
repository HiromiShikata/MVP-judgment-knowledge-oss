import type { TenantSubscriptionStatus } from "../../entity/TenantSubscription.js";
import type { StripeSubscriptionStatus } from "../adapter-interface/paidSaasPorts.js";

export const tenantSubscriptionStatusFromStripe = (
  status: StripeSubscriptionStatus,
): TenantSubscriptionStatus => {
  switch (status) {
    case "active":
    case "trialing":
      return "active";
    case "past_due":
    case "unpaid":
    case "incomplete":
    case "paused":
      return "paymentFailed";
    case "canceled":
      return "ended";
    case "incomplete_expired":
      return "pendingPayment";
  }
};
