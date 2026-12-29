import { BadRequestError, UnavailableError } from "../../entity/DomainError.js";
import type { AppDependencies } from "../adapter-interface/ports.js";
import { auditLogRecord } from "../audit/auditLogRecord.js";
import { hashSessionToken } from "../sessionAuth.js";

const passwordResetLifetimeMilliseconds = 60 * 60 * 1000;
const minimumPasswordLength = 12;

export const requestPasswordReset = async (
  dependencies: AppDependencies,
  input: { email: string },
): Promise<void> => {
  if (!dependencies.mail) throw new UnavailableError();
  const user = await dependencies.userRepository.findUserByEmail(input.email);
  if (!user) return;
  const now = dependencies.clock.now();
  const token = dependencies.tokenGenerator.generate();
  await dependencies.passwordResetRequestRepository.invalidateOpenPasswordResetRequests(
    user.id,
    now,
  );
  await dependencies.passwordResetRequestRepository.savePasswordResetRequest({
    id: crypto.randomUUID(),
    userId: user.id,
    tokenHash: await hashSessionToken(token),
    expiresAt: new Date(now.getTime() + passwordResetLifetimeMilliseconds),
    consumedAt: null,
  });
  await dependencies.mail.send({
    to: user.email,
    subject: "パスワードの再設定",
    text: `次のリンクから 1 時間以内にパスワードを再設定してください。\n${new URL(
      `/password-reset/confirm?token=${encodeURIComponent(token)}`,
      dependencies.paidSaas.appBaseUrl,
    ).toString()}\n`,
  });
};

export const confirmPasswordReset = async (
  dependencies: AppDependencies,
  input: { token: string; password: string; ipAddress: string | null },
): Promise<void> => {
  if (input.password.length < minimumPasswordLength)
    throw new BadRequestError();
  const now = dependencies.clock.now();
  const request =
    await dependencies.passwordResetRequestRepository.findPasswordResetRequestByTokenHash(
      await hashSessionToken(input.token),
    );
  if (!request || request.expiresAt.getTime() <= now.getTime())
    throw new BadRequestError();
  if (
    !(await dependencies.passwordResetRequestRepository.consumePasswordResetRequest(
      request.id,
      now,
    ))
  )
    throw new BadRequestError();
  const user = await dependencies.userRepository.findUserByIdInAnyTenant(
    request.userId,
  );
  if (!user) throw new BadRequestError();
  user.passwordHash = await dependencies.passwordHasher.hash(input.password);
  await dependencies.userRepository.updateUser(user);
  await dependencies.sessionRepository.deleteSessionsByUserId(user.id);
  await dependencies.loginChallengeRepository.deleteLoginChallengesByUserId(
    user.id,
  );
  if (user.tenantId !== null)
    await auditLogRecord(dependencies, {
      tenantId: user.tenantId,
      actorUserId: user.id,
      actorEmail: user.email,
      action: "passwordReset",
      targetType: "user",
      targetId: user.id,
      ipAddress: input.ipAddress,
    });
};
