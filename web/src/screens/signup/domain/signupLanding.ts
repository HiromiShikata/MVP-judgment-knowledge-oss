export type SignedInSession = {
  subscriptionStatus?: string | null;
  permissions: string[];
};

export const signedInLandingPath = (
  session: SignedInSession,
): "/" | "/signup/plan" =>
  session.subscriptionStatus === "pendingPayment" &&
  session.permissions.includes("manageSubscription")
    ? "/signup/plan"
    : "/";

export type SignupPlanAccess = "choosePlan" | "ownerOnly" | "alreadyContracted";

export const signupPlanAccess = (
  session: SignedInSession | null,
): SignupPlanAccess => {
  if (session === null) return "choosePlan";
  if (
    session.subscriptionStatus !== undefined &&
    session.subscriptionStatus !== null &&
    session.subscriptionStatus !== "pendingPayment"
  )
    return "alreadyContracted";
  return session.permissions.includes("manageSubscription")
    ? "choosePlan"
    : "ownerOnly";
};
