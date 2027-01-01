import type { AppDependencies } from "../adapter-interface/ports.js";
import { hashSessionToken } from "../sessionAuth.js";
import { parseAllowedOidcIssuer } from "./oidcUrl.js";
import { s256CodeChallenge } from "./pkce.js";
import { ssoCallbackUrl } from "./ssoConnectionView.js";

const LOGIN_ATTEMPT_LIFETIME_MS = 10 * 60 * 1000;

export const ssoLoginStart = async (
  dependencies: AppDependencies,
  input: { email: string },
): Promise<
  | { kind: "notConfigured" }
  | { kind: "started"; authorizationUrl: string; state: string }
> => {
  const domain = input.email.split("@").at(-1)?.toLowerCase() ?? "";
  if (!input.email.includes("@") || domain === "")
    return { kind: "notConfigured" };
  const matches = (await dependencies.tenantRepository.listTenants()).filter(
    (tenant) => tenant.allowedEmailDomain?.toLowerCase() === domain,
  );
  const tenant = matches.length === 1 ? matches[0] : undefined;
  if (tenant === undefined) return { kind: "notConfigured" };
  const connection =
    await dependencies.tenantOidcConnectionRepository.findTenantOidcConnection(
      tenant.id,
    );
  if (connection === null) return { kind: "notConfigured" };
  if (!connection.enabled) return { kind: "notConfigured" };
  if (dependencies.oidc === null) return { kind: "notConfigured" };
  const issuer = parseAllowedOidcIssuer(connection.issuer);
  if (issuer === null) return { kind: "notConfigured" };
  const discovery = await dependencies.oidc.discover(issuer);
  const state = dependencies.tokenGenerator.generate();
  const nonce = dependencies.tokenGenerator.generate();
  const codeVerifier = dependencies.tokenGenerator.generate();
  const now = dependencies.clock.now();
  await dependencies.oidcLoginAttemptRepository.saveOidcLoginAttempt({
    stateHash: await hashSessionToken(state),
    tenantId: tenant.id,
    nonce,
    codeVerifier,
    expiresAt: new Date(now.getTime() + LOGIN_ATTEMPT_LIFETIME_MS),
  });
  return {
    kind: "started",
    state,
    authorizationUrl: dependencies.oidc.buildAuthorizationUrl({
      discovery,
      clientId: connection.clientId,
      redirectUri: ssoCallbackUrl(dependencies.paidSaas.appBaseUrl),
      state,
      nonce,
      codeChallenge: await s256CodeChallenge(codeVerifier),
    }),
  };
};
