import { createLocalJWKSet, type JWK, jwtVerify } from "jose";
import type {
  OidcDiscovery,
  OidcPort,
} from "../../domain/usecase/adapter-interface/paidSaasPorts.js";
import {
  parseAllowedOidcEndpointUrl,
  parseAllowedOidcIssuer,
} from "../../domain/usecase/sso/oidcUrl.js";

const ASYMMETRIC_ALGORITHMS = [
  "RS256",
  "RS384",
  "RS512",
  "PS256",
  "PS384",
  "PS512",
  "ES256",
  "ES384",
  "ES512",
];
const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_MAX_BYTES = 64 * 1024;

export type OidcFetch = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export type OidcAdapterOptions = {
  fetch?: OidcFetch;
  timeoutMs?: number;
  maxBytes?: number;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const readLimitedText = async (
  response: Response,
  maxBytes: number,
): Promise<string> => {
  const declared = Number(response.headers.get("content-length") ?? "0");
  if (declared > maxBytes) throw new Error("OIDC response is too large");
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error("OIDC response is too large");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
};

const requireUrl = (value: unknown): URL => {
  const url =
    typeof value === "string" ? parseAllowedOidcEndpointUrl(value) : null;
  if (url === null) throw new Error("OIDC endpoint URL is not allowed");
  return url;
};

export class OidcAdapter implements OidcPort {
  private readonly fetchImpl: OidcFetch | undefined;
  private readonly timeoutMs: number;
  private readonly maxBytes: number;

  constructor(options: OidcAdapterOptions = {}) {
    this.fetchImpl = options.fetch;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  }

  private async requestJson(
    url: URL,
    init: RequestInit = {},
  ): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const send =
        this.fetchImpl ?? ((input, options) => fetch(input, options));
      const response = await send(url.toString(), {
        ...init,
        redirect: "manual",
        signal: controller.signal,
      });
      if (!response.ok)
        throw new Error(`OIDC request failed with HTTP ${response.status}`);
      return JSON.parse(await readLimitedText(response, this.maxBytes));
    } finally {
      clearTimeout(timer);
    }
  }

  async discover(issuer: string): Promise<OidcDiscovery> {
    const configured = parseAllowedOidcIssuer(issuer);
    if (configured === null) throw new Error("OIDC issuer is not allowed");
    const document = await this.requestJson(
      new URL(`${configured}/.well-known/openid-configuration`),
    );
    if (!isRecord(document) || document.issuer !== configured)
      throw new Error(
        "OIDC discovery issuer does not match the configured issuer",
      );
    return {
      issuer: configured,
      authorizationEndpoint: requireUrl(
        document.authorization_endpoint,
      ).toString(),
      tokenEndpoint: requireUrl(document.token_endpoint).toString(),
      jwksUri: requireUrl(document.jwks_uri).toString(),
    };
  }

  buildAuthorizationUrl(input: {
    discovery: OidcDiscovery;
    clientId: string;
    redirectUri: string;
    state: string;
    nonce: string;
    codeChallenge: string;
  }): string {
    const url = new URL(input.discovery.authorizationEndpoint);
    url.search = new URLSearchParams({
      response_type: "code",
      client_id: input.clientId,
      redirect_uri: input.redirectUri,
      scope: "openid email",
      state: input.state,
      nonce: input.nonce,
      code_challenge: input.codeChallenge,
      code_challenge_method: "S256",
    }).toString();
    return url.toString();
  }

  async exchangeCode(input: {
    discovery: OidcDiscovery;
    clientId: string;
    clientSecret: string;
    redirectUri: string;
    code: string;
    codeVerifier: string;
    expectedNonce: string;
  }): Promise<{ email: string; emailVerified: boolean; nonce: string }> {
    const tokenResponse = await this.requestJson(
      requireUrl(input.discovery.tokenEndpoint),
      {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          accept: "application/json",
        },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code: input.code,
          redirect_uri: input.redirectUri,
          client_id: input.clientId,
          client_secret: input.clientSecret,
          code_verifier: input.codeVerifier,
        }).toString(),
      },
    );
    const idToken = isRecord(tokenResponse)
      ? tokenResponse.id_token
      : undefined;
    if (typeof idToken !== "string")
      throw new Error("OIDC ID token is missing");
    const jwks = await this.requestJson(requireUrl(input.discovery.jwksUri));
    const keys = isRecord(jwks) && Array.isArray(jwks.keys) ? jwks.keys : [];
    const publicKeys = keys.filter(
      (key): key is JWK => isRecord(key) && key.kty !== "oct",
    );
    const { payload } = await jwtVerify(
      idToken,
      createLocalJWKSet({ keys: publicKeys }),
      {
        issuer: input.discovery.issuer,
        audience: input.clientId,
        algorithms: ASYMMETRIC_ALGORITHMS,
      },
    );
    if (typeof payload.email !== "string")
      throw new Error("OIDC ID token has no e-mail");
    if (
      typeof payload.nonce !== "string" ||
      payload.nonce !== input.expectedNonce
    )
      throw new Error("OIDC nonce does not match");
    return {
      email: payload.email,
      emailVerified: payload.email_verified === true,
      nonce: payload.nonce,
    };
  }
}
