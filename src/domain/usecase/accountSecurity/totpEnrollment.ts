import { ConflictError, UnauthorizedError } from "../../entity/DomainError.js";
import type { User } from "../../entity/User.js";
import {
  encodeBase32,
  matchTotpTimeStep,
  totpOtpauthUrl,
} from "../../totp/totp.js";
import type { AppDependencies } from "../adapter-interface/ports.js";
import { auditLogRecord } from "../audit/auditLogRecord.js";
import { authenticate } from "../sessionAuth.js";
import { issueSession } from "../sessionCreate.js";
import { findActiveLoginChallenge } from "./loginChallenge.js";
import {
  assertNotEnrolled,
  decryptTotpSecret,
  encryptTotpSecret,
  generateRecoveryCodes,
  hashRecoveryCodes,
  isTotpFactorLocked,
  newTotpSecret,
  normalizeTotpCode,
  recordTotpFailure,
} from "./totpFactor.js";

export type EnrollmentActor =
  | { kind: "session"; token: string }
  | { kind: "challenge"; challengeToken: string };

type ResolvedEnrollment = {
  user: User;
  tenantId: string | null;
  challengeId: string | null;
};

const resolveEnrollmentUser = async (
  dependencies: AppDependencies,
  actor: EnrollmentActor,
): Promise<ResolvedEnrollment> => {
  if (actor.kind === "session") {
    const auth = await authenticate(dependencies, actor.token);
    return {
      user: auth.user,
      tenantId: auth.session.tenantId,
      challengeId: null,
    };
  }
  const challenge = await findActiveLoginChallenge(dependencies, {
    challengeToken: actor.challengeToken,
    purpose: "totpEnrollment",
  });
  const user = await dependencies.userRepository.findUserByIdInAnyTenant(
    challenge.userId,
  );
  if (!user) throw new UnauthorizedError();
  return { user, tenantId: challenge.tenantId, challengeId: challenge.id };
};

export const startTotpEnrollment = async (
  dependencies: AppDependencies,
  actor: EnrollmentActor,
): Promise<{ secret: string; otpauthUrl: string }> => {
  const { user } = await resolveEnrollmentUser(dependencies, actor);
  assertNotEnrolled(
    await dependencies.userTotpFactorRepository.findUserTotpFactor(user.id),
  );
  const secret = newTotpSecret();
  await dependencies.userTotpFactorRepository.saveUserTotpFactor({
    userId: user.id,
    encryptedSecret: await encryptTotpSecret(dependencies, secret),
    confirmedAt: null,
    lastUsedTimeStep: null,
    failedAttemptCount: 0,
    lockedUntil: null,
    recoveryCodeHashes: [],
  });
  const secretBase32 = encodeBase32(secret);
  return {
    secret: secretBase32,
    otpauthUrl: totpOtpauthUrl({
      issuer: dependencies.paidSaas.productName,
      accountName: user.email,
      secretBase32,
    }),
  };
};

export const confirmTotpEnrollment = async (
  dependencies: AppDependencies,
  actor: EnrollmentActor,
  input: { code: string; ipAddress: string | null },
): Promise<{
  recoveryCodes: string[];
  login: Awaited<ReturnType<typeof issueSession>> | null;
}> => {
  const { user, tenantId, challengeId } = await resolveEnrollmentUser(
    dependencies,
    actor,
  );
  const factor = await dependencies.userTotpFactorRepository.findUserTotpFactor(
    user.id,
  );
  if (!factor || factor.confirmedAt) throw new ConflictError();
  if (isTotpFactorLocked(dependencies, factor)) throw new UnauthorizedError();
  const timeStep = await matchTotpTimeStep({
    secret: await decryptTotpSecret(dependencies, factor),
    epochMillis: dependencies.clock.now().getTime(),
    code: normalizeTotpCode(input.code),
  });
  if (timeStep === null) {
    await recordTotpFailure(dependencies, user.id);
    throw new UnauthorizedError();
  }
  const recoveryCodes = generateRecoveryCodes();
  await dependencies.userTotpFactorRepository.saveUserTotpFactor({
    ...factor,
    confirmedAt: dependencies.clock.now(),
    lastUsedTimeStep: timeStep,
    failedAttemptCount: 0,
    lockedUntil: null,
    recoveryCodeHashes: await hashRecoveryCodes(recoveryCodes),
  });
  if (challengeId !== null) {
    if (
      !(await dependencies.loginChallengeRepository.consumeLoginChallenge(
        challengeId,
      ))
    )
      throw new UnauthorizedError();
  }
  await recordFactorChange(
    dependencies,
    user,
    "factorEnabled",
    input.ipAddress,
  );
  if (challengeId === null) return { recoveryCodes, login: null };
  return {
    recoveryCodes,
    login: await issueSession(dependencies, user, tenantId),
  };
};

export const disableTotp = async (
  dependencies: AppDependencies,
  input: { token: string; password: string; ipAddress: string | null },
): Promise<void> => {
  const auth = await authenticate(dependencies, input.token);
  if (
    !(await dependencies.passwordHasher.verify(
      input.password,
      auth.user.passwordHash,
    ))
  )
    throw new UnauthorizedError();
  const tenant = auth.user.tenantId
    ? await dependencies.tenantRepository.findTenantById(auth.user.tenantId)
    : null;
  if (tenant?.totpRequired) throw new ConflictError();
  await dependencies.userTotpFactorRepository.deleteUserTotpFactor(
    auth.user.id,
  );
  await recordFactorChange(
    dependencies,
    auth.user,
    "factorDisabled",
    input.ipAddress,
  );
};

const recordFactorChange = async (
  dependencies: AppDependencies,
  user: User,
  action: "factorEnabled" | "factorDisabled",
  ipAddress: string | null,
): Promise<void> => {
  if (user.tenantId === null) return;
  await auditLogRecord(dependencies, {
    tenantId: user.tenantId,
    actorUserId: user.id,
    actorEmail: user.email,
    action,
    targetType: "user",
    targetId: user.id,
    ipAddress,
  });
};
