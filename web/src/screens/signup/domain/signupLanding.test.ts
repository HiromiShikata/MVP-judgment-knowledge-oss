import { describe, expect, it } from "vitest";
import {
  type SignedInSession,
  signedInLandingPath,
  signupPlanAccess,
} from "./signupLanding";

const owner = (subscriptionStatus: string | null): SignedInSession => ({
  subscriptionStatus,
  permissions: ["manageSubscription", "manageUsers"],
});
const member = (subscriptionStatus: string | null): SignedInSession => ({
  subscriptionStatus,
  permissions: ["viewJudgmentCases"],
});

describe("signedInLandingPath", () => {
  it.each([
    {
      name: "an Owner whose plan is not yet paid goes back to the plan choice",
      session: owner("pendingPayment"),
      expected: "/signup/plan",
    },
    {
      name: "a member of a tenant whose plan is not yet paid stays on the dashboard",
      session: member("pendingPayment"),
      expected: "/",
    },
    {
      name: "an Owner of a paid tenant stays on the dashboard",
      session: owner("active"),
      expected: "/",
    },
    {
      name: "an Owner of a failed payment stays on the dashboard",
      session: owner("paymentFailed"),
      expected: "/",
    },
    {
      name: "a tenant without a subscription record, from before the paid features, stays on the dashboard",
      session: owner(null),
      expected: "/",
    },
    {
      name: "a session without the paid features stays on the dashboard",
      session: { permissions: ["manageSubscription"] },
      expected: "/",
    },
  ])("$name", ({ session, expected }) => {
    expect(signedInLandingPath(session)).toBe(expected);
  });
});

describe("signupPlanAccess", () => {
  it.each([
    {
      name: "a visitor who is not signed in chooses a plan",
      session: null,
      expected: "choosePlan",
    },
    {
      name: "an Owner whose plan is not yet paid chooses a plan",
      session: owner("pendingPayment"),
      expected: "choosePlan",
    },
    {
      name: "a member whose plan is not yet paid is told to ask the Owner",
      session: member("pendingPayment"),
      expected: "ownerOnly",
    },
    {
      name: "an Owner of an active contract cannot choose a plan again",
      session: owner("active"),
      expected: "alreadyContracted",
    },
    {
      name: "an Owner of a failed payment cannot choose a plan again",
      session: owner("paymentFailed"),
      expected: "alreadyContracted",
    },
    {
      name: "an Owner of an ended contract cannot choose a plan again",
      session: owner("ended"),
      expected: "alreadyContracted",
    },
  ])("$name", ({ session, expected }) => {
    expect(signupPlanAccess(session)).toBe(expected);
  });
});
