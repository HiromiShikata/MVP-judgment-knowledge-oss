import { ConflictError, UnavailableError } from "../../entity/DomainError.js";
import type { AppDependencies } from "../adapter-interface/ports.js";
import { auditLogRecord } from "../audit/auditLogRecord.js";
import { authenticate, requirePermission } from "../sessionAuth.js";

export const portalSessionCreate = async (
  dependencies: AppDependencies,
  input: { token: string; ipAddress: string | null },
): Promise<{ url: string }> => {
  const auth = await authenticate(dependencies, input.token);
  requirePermission(auth, "manageSubscription");
  const tenantId = auth.session.tenantId;
  if (tenantId === null) throw new ConflictError();
  const payment = dependencies.payment;
  if (payment === null) throw new UnavailableError();
  const subscription =
    await dependencies.tenantSubscriptionRepository.findTenantSubscription(
      tenantId,
    );
  const stripeCustomerId = subscription?.stripeCustomerId ?? null;
  if (stripeCustomerId === null) throw new ConflictError();
  const url = await payment.createPortalSession({
    stripeCustomerId,
    returnUrl: `${dependencies.paidSaas.appBaseUrl}/subscription`,
  });
  await auditLogRecord(dependencies, {
    tenantId,
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "portalOpened",
    targetType: "tenant",
    targetId: tenantId,
    ipAddress: input.ipAddress,
  });
  return { url };
};
