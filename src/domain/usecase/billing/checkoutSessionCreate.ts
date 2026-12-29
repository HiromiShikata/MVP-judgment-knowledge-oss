import {
  BadRequestError,
  ConflictError,
  UnavailableError,
} from "../../entity/DomainError.js";
import type { SubscriptionPlan } from "../../entity/SubscriptionPlan.js";
import type { TenantSubscription } from "../../entity/TenantSubscription.js";
import type { AppDependencies } from "../adapter-interface/ports.js";
import { auditLogRecord } from "../audit/auditLogRecord.js";
import { authenticate, requirePermission } from "../sessionAuth.js";
import { saveSubscriptionSnapshot } from "./stripeWebhookHandle.js";

export const checkoutSessionCreate = async (
  dependencies: AppDependencies,
  input: { token: string; planCode: string; ipAddress: string | null },
): Promise<{ url: string }> => {
  const auth = await authenticate(dependencies, input.token);
  requirePermission(auth, "manageSubscription");
  const tenantId = auth.session.tenantId;
  if (tenantId === null) throw new BadRequestError();
  const plan: SubscriptionPlan | undefined = dependencies.paidSaas.plans.find(
    (candidate) => candidate.code === input.planCode,
  );
  if (plan === undefined) throw new BadRequestError();
  const payment = dependencies.payment;
  if (payment === null) throw new UnavailableError();

  const existing =
    await dependencies.tenantSubscriptionRepository.findTenantSubscription(
      tenantId,
    );
  if (
    existing !== null &&
    (existing.status === "ended" || existing.dataDeletedAt !== null)
  )
    throw new ConflictError();
  if (
    existing !== null &&
    existing.stripeSubscriptionId !== null &&
    (existing.status === "active" || existing.status === "paymentFailed")
  )
    throw new ConflictError();

  const agreements =
    await dependencies.termsAgreementRepository.listTermsAgreements(tenantId);
  const legal = dependencies.paidSaas.legalVersions;
  const agreed = agreements.some(
    (agreement) =>
      agreement.termsOfServiceVersion === legal.termsOfService &&
      agreement.privacyPolicyVersion === legal.privacyPolicy,
  );
  if (!agreed) throw new ConflictError();

  const tenant = await dependencies.tenantRepository.findTenantById(tenantId);
  if (tenant === null) throw new UnavailableError();
  const stripeCustomerId =
    existing?.stripeCustomerId ??
    (await payment.createCustomer({
      tenantId,
      email: auth.user.email,
      name: tenant.name,
      idempotencyKey: `customer-${tenantId}`,
    }));
  const observedAt = dependencies.clock.now();
  const customerSubscriptions =
    await payment.listCustomerSubscriptions(stripeCustomerId);
  const liveSubscription = customerSubscriptions.find(
    (subscription) =>
      subscription.status !== "canceled" &&
      subscription.status !== "incomplete_expired",
  );
  if (liveSubscription !== undefined) {
    await saveSubscriptionSnapshot(
      dependencies,
      `checkout:${tenantId}`,
      liveSubscription,
      observedAt,
    );
    throw new ConflictError();
  }
  const openSessions = await payment.listOpenCheckoutSessions(stripeCustomerId);
  const reusable = openSessions.find(
    (session) =>
      session.stripePriceId === plan.stripePriceId && session.url !== null,
  );
  for (const session of openSessions) {
    if (session !== reusable) await payment.expireCheckoutSession(session.id);
  }
  const pending: TenantSubscription =
    existing === null
      ? {
          tenantId,
          planCode: plan.code,
          status: "pendingPayment",
          stripeCustomerId,
          stripeSubscriptionId: null,
          currentPeriodStart: null,
          currentPeriodEnd: null,
          cancelAtPeriodEnd: false,
          startedAt: null,
          endedAt: null,
          dataDeletedAt: null,
        }
      : {
          ...existing,
          planCode: plan.code,
          status: "pendingPayment",
          stripeCustomerId,
        };
  await dependencies.tenantSubscriptionRepository.saveTenantSubscription(
    pending,
  );

  if (reusable !== undefined && reusable.url !== null)
    return { url: reusable.url };
  const url = await payment.createCheckoutSession({
    tenantId,
    stripeCustomerId,
    stripePriceId: plan.stripePriceId,
    successUrl: `${dependencies.paidSaas.appBaseUrl}/subscription?checkout=success`,
    cancelUrl: `${dependencies.paidSaas.appBaseUrl}/subscription?checkout=cancel`,
    idempotencyKey: `checkout-${tenantId}-${plan.code}`,
  });
  await auditLogRecord(dependencies, {
    tenantId,
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "checkoutStarted",
    targetType: "tenant",
    targetId: tenantId,
    ipAddress: input.ipAddress,
  });
  return { url };
};
