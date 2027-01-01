import { UnauthorizedError } from "../../entity/DomainError.js";
import type { LoginChallenge } from "../../entity/LoginChallenge.js";
import type { User } from "../../entity/User.js";
import type { AppDependencies, Tenant } from "../adapter-interface/ports.js";
import { hashSessionToken } from "../sessionAuth.js";

export const loginChallengeLifetimeMilliseconds = 10 * 60 * 1000;

export type LoginChallengePurpose = LoginChallenge["purpose"];

export type SecondFactorRequirement =
  | { kind: "session" }
  | {
      kind: "challenge";
      challengeToken: string;
      purpose: LoginChallengePurpose;
    };

export const issueLoginChallenge = async (
  dependencies: AppDependencies,
  input: {
    userId: string;
    tenantId: string | null;
    purpose: LoginChallengePurpose;
  },
): Promise<{ challengeToken: string; purpose: LoginChallengePurpose }> => {
  const challengeToken = dependencies.tokenGenerator.generate();
  await dependencies.loginChallengeRepository.saveLoginChallenge({
    id: crypto.randomUUID(),
    userId: input.userId,
    tenantId: input.tenantId,
    tokenHash: await hashSessionToken(challengeToken),
    expiresAt: new Date(
      dependencies.clock.now().getTime() + loginChallengeLifetimeMilliseconds,
    ),
    purpose: input.purpose,
  });
  return { challengeToken, purpose: input.purpose };
};

export const requireSecondFactor = async (
  dependencies: AppDependencies,
  input: { user: User; tenant: Tenant | null; tenantId: string | null },
): Promise<SecondFactorRequirement> => {
  const factor = await dependencies.userTotpFactorRepository.findUserTotpFactor(
    input.user.id,
  );
  if (factor?.confirmedAt)
    return {
      kind: "challenge",
      ...(await issueLoginChallenge(dependencies, {
        userId: input.user.id,
        tenantId: input.tenantId,
        purpose: "totp",
      })),
    };
  if (input.tenant?.totpRequired && dependencies.paidSaas.enabled)
    return {
      kind: "challenge",
      ...(await issueLoginChallenge(dependencies, {
        userId: input.user.id,
        tenantId: input.tenantId,
        purpose: "totpEnrollment",
      })),
    };
  return { kind: "session" };
};

export const findActiveLoginChallenge = async (
  dependencies: AppDependencies,
  input: { challengeToken: string; purpose: LoginChallengePurpose },
): Promise<LoginChallenge> => {
  if (!input.challengeToken) throw new UnauthorizedError();
  const challenge =
    await dependencies.loginChallengeRepository.findLoginChallengeByTokenHash(
      await hashSessionToken(input.challengeToken),
    );
  if (
    !challenge ||
    challenge.purpose !== input.purpose ||
    challenge.expiresAt.getTime() <= dependencies.clock.now().getTime()
  )
    throw new UnauthorizedError();
  return challenge;
};
