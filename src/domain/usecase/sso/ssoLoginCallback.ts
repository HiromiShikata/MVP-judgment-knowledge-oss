import { UnauthorizedError } from "../../entity/DomainError.js";
import {
  requireSecondFactor,
  type SecondFactorRequirement,
} from "../accountSecurity/loginChallenge.js";
import type { AppDependencies } from "../adapter-interface/ports.js";
import { hashSessionToken } from "../sessionAuth.js";
import { issueSession } from "../sessionCreate.js";
import { parseAllowedOidcIssuer } from "./oidcUrl.js";
import { ssoCallbackUrl } from "./ssoConnectionView.js";

export const ssoLoginCallback = async (
  dependencies: AppDependencies,
  input: { code: string; state: string; bindingState: string },
): Promise<
  | { kind: "session"; token: string }
  | Extract<SecondFactorRequirement, { kind: "challenge" }>
> => {
  if (input.state === "" || input.state !== input.bindingState)
    throw new UnauthorizedError();
  if (dependencies.oidc === null || dependencies.secretCipher === null)
    throw new UnauthorizedError();
  const attempt =
    await dependencies.oidcLoginAttemptRepository.consumeOidcLoginAttempt(
      await hashSessionToken(input.state),
      dependencies.clock.now(),
    );
  if (attempt === null) throw new UnauthorizedError();
  const connection =
    await dependencies.tenantOidcConnectionRepository.findTenantOidcConnection(
      attempt.tenantId,
    );
  const issuer = connection ? parseAllowedOidcIssuer(connection.issuer) : null;
  if (connection === null || !connection.enabled || issuer === null)
    throw new UnauthorizedError();
  const discovery = await dependencies.oidc.discover(issuer);
  const result = await dependencies.oidc.exchangeCode({
    discovery,
    clientId: connection.clientId,
    clientSecret: await dependencies.secretCipher.decrypt(
      connection.encryptedClientSecret,
    ),
    redirectUri: ssoCallbackUrl(dependencies.paidSaas.appBaseUrl),
    code: input.code,
    codeVerifier: attempt.codeVerifier,
    expectedNonce: attempt.nonce,
  });
  if (!result.emailVerified || result.nonce !== attempt.nonce)
    throw new UnauthorizedError();
  const user = await dependencies.userRepository.findUserByEmail(result.email);
  if (!user || user.tenantId !== attempt.tenantId)
    throw new UnauthorizedError();
  const tenant = await dependencies.tenantRepository.findTenantById(
    attempt.tenantId,
  );
  if (!tenant) throw new UnauthorizedError();
  const secondFactor = await requireSecondFactor(dependencies, {
    user,
    tenant,
    tenantId: tenant.id,
  });
  if (secondFactor.kind === "challenge") return secondFactor;
  const session = await issueSession(dependencies, user, tenant.id);
  return { kind: "session", token: session.token };
};
