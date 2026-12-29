import { ConflictError, UnavailableError } from "../../entity/DomainError.js";
import type { AppDependencies } from "../adapter-interface/ports.js";
import { authenticate, requirePermission } from "../sessionAuth.js";

export const subscriptionInvoiceUrlFind = async (
  dependencies: AppDependencies,
  input: { token: string },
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
  const url = await payment.openInvoiceUrl(stripeCustomerId);
  if (url === null) throw new ConflictError();
  return { url };
};
