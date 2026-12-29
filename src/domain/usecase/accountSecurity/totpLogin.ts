import { UnauthorizedError } from "../../entity/DomainError.js";
import type { AppDependencies } from "../adapter-interface/ports.js";
import { issueSession } from "../sessionCreate.js";
import { findActiveLoginChallenge } from "./loginChallenge.js";
import { verifyTotpFactorCode } from "./totpFactor.js";

export const verifyTotpLogin = async (
  dependencies: AppDependencies,
  input: { challengeToken: string; code: string },
): Promise<Awaited<ReturnType<typeof issueSession>>> => {
  const challenge = await findActiveLoginChallenge(dependencies, {
    challengeToken: input.challengeToken,
    purpose: "totp",
  });
  const user = await dependencies.userRepository.findUserByIdInAnyTenant(
    challenge.userId,
  );
  const factor = await dependencies.userTotpFactorRepository.findUserTotpFactor(
    challenge.userId,
  );
  if (!user || !factor?.confirmedAt) throw new UnauthorizedError();
  await verifyTotpFactorCode(dependencies, { factor, code: input.code });
  if (
    !(await dependencies.loginChallengeRepository.consumeLoginChallenge(
      challenge.id,
    ))
  )
    throw new UnauthorizedError();
  return issueSession(dependencies, user, challenge.tenantId);
};
