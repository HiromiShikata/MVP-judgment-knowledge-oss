import { ConflictError, ForbiddenError } from "../../entity/DomainError.js";
import type { TermsAgreement } from "../../entity/TermsAgreement.js";
import type { AppDependencies } from "../adapter-interface/ports.js";
import { auditLogRecord } from "../audit/auditLogRecord.js";
import { authenticate, requirePermission } from "../sessionAuth.js";
import { signupOfferingGet } from "./signupOfferingGet.js";

export const termsAgreementCreate = async (
  dependencies: AppDependencies,
  input: {
    sessionToken: string;
    termsOfServiceVersion: string;
    privacyPolicyVersion: string;
    ipAddress: string | null;
  },
): Promise<TermsAgreement> => {
  const auth = await authenticate(dependencies, input.sessionToken);
  requirePermission(auth, "manageSubscription");
  const offering = await signupOfferingGet(dependencies);
  if (
    input.termsOfServiceVersion !== offering.legal.termsOfServiceVersion ||
    input.privacyPolicyVersion !== offering.legal.privacyPolicyVersion
  )
    throw new ConflictError();
  if (auth.user.tenantId === null) throw new ForbiddenError();
  const agreement: TermsAgreement = {
    id: `terms-agreement-${crypto.randomUUID()}`,
    tenantId: auth.user.tenantId,
    userId: auth.user.id,
    termsOfServiceVersion: input.termsOfServiceVersion,
    privacyPolicyVersion: input.privacyPolicyVersion,
    agreedAt: dependencies.clock.now(),
  };
  await dependencies.termsAgreementRepository.saveTermsAgreement(agreement);
  await auditLogRecord(dependencies, {
    tenantId: agreement.tenantId,
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "termsAgreed",
    targetType: "termsAgreement",
    targetId: agreement.id,
    ipAddress: input.ipAddress,
  });
  return agreement;
};
