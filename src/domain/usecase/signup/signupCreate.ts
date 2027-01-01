import {
  BadRequestError,
  ConflictError,
  TermsVersionChangedError,
} from "../../entity/DomainError.js";
import type { Role } from "../../entity/Role.js";
import type { Tenant } from "../../entity/Tenant.js";
import type { TenantSubscription } from "../../entity/TenantSubscription.js";
import type { TermsAgreement } from "../../entity/TermsAgreement.js";
import type { User } from "../../entity/User.js";
import type { AppDependencies } from "../adapter-interface/ports.js";
import { auditLogRecord } from "../audit/auditLogRecord.js";
import { ownerPermissions } from "../permissionList.js";
import { hashSessionToken } from "../sessionAuth.js";
import { issueSession } from "../sessionCreate.js";
import { signupOfferingGet } from "./signupOfferingGet.js";

const minimumPasswordLength = 12;

export const signupCreate = async (
  dependencies: AppDependencies,
  input: {
    token: string;
    tenantName: string;
    userName: string;
    password: string;
    termsOfServiceVersion: string;
    privacyPolicyVersion: string;
    ipAddress: string | null;
  },
) => {
  if (input.token === "") throw new BadRequestError();
  if (input.tenantName.trim() === "") throw new BadRequestError();
  if (input.userName.trim() === "") throw new BadRequestError();
  if (input.password.length < minimumPasswordLength)
    throw new BadRequestError();
  const offering = await signupOfferingGet(dependencies);
  if (
    input.termsOfServiceVersion !== offering.legal.termsOfServiceVersion ||
    input.privacyPolicyVersion !== offering.legal.privacyPolicyVersion
  )
    throw new TermsVersionChangedError();
  const now = dependencies.clock.now();
  const request =
    await dependencies.signupRequestRepository.findSignupRequestByTokenHash(
      await hashSessionToken(input.token),
    );
  if (
    request === null ||
    request.consumedAt !== null ||
    request.expiresAt.getTime() <= now.getTime()
  )
    throw new BadRequestError();
  if (
    (await dependencies.userRepository.findUserByEmail(request.email)) !== null
  )
    throw new ConflictError();
  const tenantId = `tenant-${crypto.randomUUID()}`;
  const tenant: Tenant = {
    id: tenantId,
    name: input.tenantName,
    loginMethods: ["password"],
    allowedEmailDomain: null,
    totpRequired: false,
  };
  const ownerRole: Role = {
    id: `role-owner-${tenantId}`,
    name: "Owner",
    kind: "owner",
    permissions: ownerPermissions(),
    tenantId,
  };
  const user: User = {
    id: `user-${crypto.randomUUID()}`,
    email: request.email,
    name: input.userName,
    passwordHash: await dependencies.passwordHasher.hash(input.password),
    status: "active",
    tenantId,
    roleIds: [ownerRole.id],
    organizationIds: [],
    viewableOrganizationIds: [],
  };
  const subscription: TenantSubscription = {
    tenantId,
    planCode: null,
    status: "pendingPayment",
    stripeCustomerId: null,
    stripeSubscriptionId: null,
    currentPeriodStart: null,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    startedAt: null,
    endedAt: null,
    dataDeletedAt: null,
  };
  const termsAgreement: TermsAgreement = {
    id: `terms-agreement-${crypto.randomUUID()}`,
    tenantId,
    userId: user.id,
    termsOfServiceVersion: input.termsOfServiceVersion,
    privacyPolicyVersion: input.privacyPolicyVersion,
    agreedAt: now,
  };
  const completed = await dependencies.signupRequestRepository.completeSignup({
    tokenHash: await hashSessionToken(input.token),
    now,
    tenant,
    ownerRole,
    user,
    subscription,
    termsAgreement,
  });
  if (!completed) throw new BadRequestError();
  await auditLogRecord(dependencies, {
    tenantId,
    actorUserId: user.id,
    actorEmail: user.email,
    action: "termsAgreed",
    targetType: "termsAgreement",
    targetId: termsAgreement.id,
    ipAddress: input.ipAddress,
  });
  return issueSession(dependencies, user, tenantId);
};
