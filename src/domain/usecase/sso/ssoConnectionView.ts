import type { TenantOidcConnection } from "../../entity/TenantOidcConnection.js";

export type SsoConnectionView = {
  issuer: string | null;
  clientId: string | null;
  enabled: boolean;
  hasClientSecret: boolean;
  callbackUrl: string;
};

export const ssoCallbackUrl = (appBaseUrl: string): string =>
  `${appBaseUrl.replace(/\/+$/u, "")}/api/auth/oidc/callback`;

export const toSsoConnectionView = (
  connection: TenantOidcConnection | null,
  callbackUrl: string,
): SsoConnectionView => ({
  issuer: connection?.issuer ?? null,
  clientId: connection?.clientId ?? null,
  enabled: connection?.enabled ?? false,
  hasClientSecret: connection !== null,
  callbackUrl,
});
