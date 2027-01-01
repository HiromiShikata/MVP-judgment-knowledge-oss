import { exportJWK, generateKeyPair, type JWK, SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import type { OidcDiscovery } from "../../domain/usecase/adapter-interface/paidSaasPorts.js";
import { OidcAdapter, type OidcFetch } from "./OidcAdapter.js";

const ISSUER = "https://idp.example.test";
const CLIENT_ID = "client-a";
const NONCE = "expected-nonce";
const REDIRECT_URI = "https://app.example/api/auth/oidc/callback";

const discovery: OidcDiscovery = {
  issuer: ISSUER,
  authorizationEndpoint: `${ISSUER}/authorize`,
  tokenEndpoint: `${ISSUER}/token`,
  jwksUri: `${ISSUER}/jwks`,
};

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const signingKeys = async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const publicJwk: JWK = {
    ...(await exportJWK(publicKey)),
    kid: "key-1",
    alg: "RS256",
    use: "sig",
  };
  return { publicJwk, privateKey };
};

const sharedSigningKeys = signingKeys();

const unpublishedSigningKeyPair = generateKeyPair("RS256");

const signIdToken = (
  privateKey: CryptoKey,
  overrides: {
    issuer?: string;
    audience?: string;
    nonce?: string;
    expSeconds?: number;
    email?: string;
  } = {},
) =>
  new SignJWT({
    email: overrides.email ?? "member@tenant-a.example.test",
    email_verified: true,
    nonce: overrides.nonce ?? NONCE,
  })
    .setProtectedHeader({ alg: "RS256", kid: "key-1" })
    .setIssuer(overrides.issuer ?? ISSUER)
    .setAudience(overrides.audience ?? CLIENT_ID)
    .setSubject("subject-1")
    .setIssuedAt()
    .setExpirationTime(
      overrides.expSeconds ?? Math.floor(Date.now() / 1000) + 300,
    )
    .sign(privateKey);

const exchangeInput = {
  discovery,
  clientId: CLIENT_ID,
  clientSecret: "client-secret-value",
  redirectUri: REDIRECT_URI,
  code: "code-1",
  codeVerifier: "verifier-value",
  expectedNonce: NONCE,
};

const recordingFetch = (
  respond: (url: string) => Response | Promise<Response>,
) => {
  const calls: string[] = [];
  const fetchImpl: OidcFetch = async (input) => {
    calls.push(input);
    return respond(input);
  };
  return { fetchImpl, calls };
};

describe("OidcAdapter discovery guards", () => {
  it.each([
    { name: "an http issuer", issuer: "http://idp.example.test" },
    { name: "an IPv4 literal", issuer: "https://169.254.169.254" },
    { name: "an IPv6 literal", issuer: "https://[::1]" },
    { name: "localhost", issuer: "https://localhost" },
    { name: "a .internal name", issuer: "https://auth.internal" },
    { name: "a name without a dot", issuer: "https://intranet" },
    { name: "a non-default port", issuer: "https://idp.example.test:8443" },
    {
      name: "credentials in the URL",
      issuer: "https://user:pw@idp.example.test",
    },
    { name: "a query string", issuer: "https://idp.example.test/?x=1" },
  ])("refuses $name without any request", async ({ issuer }) => {
    const { fetchImpl, calls } = recordingFetch(() => jsonResponse({}));
    await expect(
      new OidcAdapter({ fetch: fetchImpl }).discover(issuer),
    ).rejects.toThrow();
    expect(calls).toEqual([]);
  });

  it("accepts the discovery document only when its issuer equals the configured one", async () => {
    const { fetchImpl, calls } = recordingFetch(() =>
      jsonResponse({
        issuer: ISSUER,
        authorization_endpoint: `${ISSUER}/authorize`,
        token_endpoint: `${ISSUER}/token`,
        jwks_uri: `${ISSUER}/jwks`,
      }),
    );
    const found = await new OidcAdapter({ fetch: fetchImpl }).discover(
      `${ISSUER}/`,
    );
    expect(found).toEqual(discovery);
    expect(calls).toEqual([`${ISSUER}/.well-known/openid-configuration`]);
  });

  it.each([
    {
      name: "a different issuer",
      body: {
        issuer: "https://other.example.test",
        authorization_endpoint: `${ISSUER}/authorize`,
        token_endpoint: `${ISSUER}/token`,
        jwks_uri: `${ISSUER}/jwks`,
      },
    },
    {
      name: "an endpoint on a literal address",
      body: {
        issuer: ISSUER,
        authorization_endpoint: `${ISSUER}/authorize`,
        token_endpoint: "https://10.0.0.1/token",
        jwks_uri: `${ISSUER}/jwks`,
      },
    },
    {
      name: "an endpoint over http",
      body: {
        issuer: ISSUER,
        authorization_endpoint: `${ISSUER}/authorize`,
        token_endpoint: `${ISSUER}/token`,
        jwks_uri: "http://idp.example.test/jwks",
      },
    },
  ])("refuses a discovery document with $name", async ({ body }) => {
    const { fetchImpl } = recordingFetch(() => jsonResponse(body));
    await expect(
      new OidcAdapter({ fetch: fetchImpl }).discover(ISSUER),
    ).rejects.toThrow();
  });

  it.each([
    { name: "a redirect", status: 302 },
    { name: "a server error", status: 500 },
  ])("does not follow $name from discovery", async ({ status }) => {
    const { fetchImpl, calls } = recordingFetch(
      () =>
        new Response(null, {
          status,
          headers: { location: "https://evil.example.test/" },
        }),
    );
    await expect(
      new OidcAdapter({ fetch: fetchImpl }).discover(ISSUER),
    ).rejects.toThrow();
    expect(calls).toHaveLength(1);
  });

  it("refuses a discovery document larger than the size limit", async () => {
    const { fetchImpl } = recordingFetch(() =>
      jsonResponse({ issuer: ISSUER, padding: "x".repeat(2000) }),
    );
    await expect(
      new OidcAdapter({ fetch: fetchImpl, maxBytes: 512 }).discover(ISSUER),
    ).rejects.toThrow("too large");
  });

  it("aborts a request that outlives the time limit", async () => {
    const hanging: OidcFetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new Error("aborted")),
        );
      });
    await expect(
      new OidcAdapter({ fetch: hanging, timeoutMs: 10 }).discover(ISSUER),
    ).rejects.toThrow("aborted");
  });
});

describe("OidcAdapter authorization URL", () => {
  it("carries state, nonce and an S256 challenge and nothing else secret", () => {
    const url = new URL(
      new OidcAdapter().buildAuthorizationUrl({
        discovery,
        clientId: CLIENT_ID,
        redirectUri: REDIRECT_URI,
        state: "state-1",
        nonce: NONCE,
        codeChallenge: "challenge-1",
      }),
    );
    expect(`${url.origin}${url.pathname}`).toBe(`${ISSUER}/authorize`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: "code",
      client_id: CLIENT_ID,
      redirect_uri: REDIRECT_URI,
      scope: "openid email",
      state: "state-1",
      nonce: NONCE,
      code_challenge: "challenge-1",
      code_challenge_method: "S256",
    });
  });
});

describe("OidcAdapter code exchange", () => {
  it("returns the verified e-mail, its verification flag and the nonce", async () => {
    const { publicJwk, privateKey } = await sharedSigningKeys;
    const idToken = await signIdToken(privateKey);
    const { fetchImpl } = recordingFetch((url) => {
      if (url === `${ISSUER}/token`) return jsonResponse({ id_token: idToken });
      return jsonResponse({ keys: [publicJwk] });
    });
    expect(
      await new OidcAdapter({ fetch: fetchImpl }).exchangeCode(exchangeInput),
    ).toEqual({
      email: "member@tenant-a.example.test",
      emailVerified: true,
      nonce: NONCE,
    });
  });

  it.each<{ name: string; token: (key: CryptoKey) => Promise<string> }>([
    {
      name: "a wrong issuer",
      token: (key) => signIdToken(key, { issuer: "https://evil.example.test" }),
    },
    {
      name: "a wrong audience",
      token: (key) => signIdToken(key, { audience: "another-client" }),
    },
    {
      name: "a wrong nonce",
      token: (key) => signIdToken(key, { nonce: "other-nonce" }),
    },
    {
      name: "an expired token",
      token: (key) =>
        signIdToken(key, { expSeconds: Math.floor(Date.now() / 1000) - 60 }),
    },
    {
      name: "a token signed by an unpublished key",
      token: async () => {
        const { privateKey } = await unpublishedSigningKeyPair;
        return signIdToken(privateKey);
      },
    },
    {
      name: "an HS256 token signed with a published symmetric key",
      token: async () =>
        new SignJWT({
          email: "member@tenant-a.example.test",
          email_verified: true,
          nonce: NONCE,
        })
          .setProtectedHeader({ alg: "HS256", kid: "key-1" })
          .setIssuer(ISSUER)
          .setAudience(CLIENT_ID)
          .setExpirationTime("5m")
          .sign(new TextEncoder().encode("0123456789abcdef0123456789abcdef")),
    },
  ])("refuses an ID token with $name", async ({ token }) => {
    const { publicJwk, privateKey } = await sharedSigningKeys;
    const symmetric: JWK = {
      kty: "oct",
      kid: "key-1",
      k: "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY",
    };
    const idToken = await token(privateKey);
    const { fetchImpl } = recordingFetch((url) => {
      if (url === `${ISSUER}/token`) return jsonResponse({ id_token: idToken });
      return jsonResponse({ keys: [publicJwk, symmetric] });
    });
    await expect(
      new OidcAdapter({ fetch: fetchImpl }).exchangeCode(exchangeInput),
    ).rejects.toThrow();
  });

  it("does not follow a redirect from the token endpoint", async () => {
    const { calls, fetchImpl } = recordingFetch(
      () =>
        new Response(null, {
          status: 302,
          headers: { location: "https://evil.example.test/" },
        }),
    );
    await expect(
      new OidcAdapter({ fetch: fetchImpl }).exchangeCode(exchangeInput),
    ).rejects.toThrow();
    expect(calls).toEqual([`${ISSUER}/token`]);
  });

  it("sends the client secret and PKCE verifier only in the token request body", async () => {
    const bodies: string[] = [];
    const { publicJwk, privateKey } = await sharedSigningKeys;
    const idToken = await signIdToken(privateKey);
    const fetchImpl: OidcFetch = async (input, init) => {
      if (input === `${ISSUER}/token`) {
        bodies.push(String(init?.body));
        return jsonResponse({ id_token: idToken });
      }
      return jsonResponse({ keys: [publicJwk] });
    };
    await new OidcAdapter({ fetch: fetchImpl }).exchangeCode(exchangeInput);
    const form = new URLSearchParams(bodies[0]);
    expect(form.get("code_verifier")).toBe("verifier-value");
    expect(form.get("client_secret")).toBe("client-secret-value");
  });
});
