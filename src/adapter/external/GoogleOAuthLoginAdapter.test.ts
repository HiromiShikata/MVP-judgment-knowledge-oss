import { afterEach, describe, expect, it, vi } from "vitest";
import { GoogleOAuthLoginAdapter } from "./GoogleOAuthLoginAdapter.js";

const callbackUrl = "https://app.example/auth/google/callback";

describe("GoogleOAuthLoginAdapter", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("uses the unbound global fetch when no fetcher is injected", async () => {
    const requests: Request[] = [];
    vi.stubGlobal(
      "fetch",
      async (input: Request | URL | string, init?: RequestInit) => {
        const request = new Request(input, init);
        requests.push(request);
        return request.url.endsWith("/token")
          ? new Response(JSON.stringify({ access_token: "access-token" }), {
              status: 200,
            })
          : new Response(
              JSON.stringify({
                email: "global-fetch@example.test",
                email_verified: true,
                name: "Global Fetch User",
              }),
              { status: 200 },
            );
      },
    );
    const Constructor = GoogleOAuthLoginAdapter as unknown as new (input: {
      clientId: string;
      clientSecret: string;
    }) => GoogleOAuthLoginAdapter;
    const adapter = new Constructor({
      clientId: "client-id",
      clientSecret: "client-secret",
    });
    await expect(
      adapter.exchangeAuthorizationCode({
        code: "code",
        redirectUri: callbackUrl,
      }),
    ).resolves.toMatchObject({
      email: "global-fetch@example.test",
      emailVerified: true,
    });
    expect(requests).toHaveLength(2);
  });

  it("builds the authorization URL with the exact OAuth parameters", () => {
    const adapter = new GoogleOAuthLoginAdapter({
      clientId: "client-id",
      clientSecret: "client-secret",
      fetch: async () => new Response(),
    });
    const authorizationUrl = new URL(
      adapter.buildAuthorizationUrl({
        state: "state value",
        redirectUri: callbackUrl,
      }),
    );

    expect(authorizationUrl.origin + authorizationUrl.pathname).toBe(
      "https://accounts.google.com/o/oauth2/v2/auth",
    );
    expect(Object.fromEntries(authorizationUrl.searchParams)).toEqual({
      client_id: "client-id",
      redirect_uri: callbackUrl,
      response_type: "code",
      scope: "openid email profile",
      state: "state value",
    });
  });

  it("exchanges the code with the exact token request and maps verified userinfo", async () => {
    const requests: Request[] = [];
    const fetch = async (input: Request | URL | string, init?: RequestInit) => {
      const request = new Request(input, init);
      requests.push(request);
      if (request.url === "https://oauth2.googleapis.com/token") {
        return new Response(JSON.stringify({ access_token: "access-token" }), {
          status: 200,
        });
      }
      return new Response(
        JSON.stringify({
          email: "user@example.com",
          email_verified: true,
          name: "利用者",
        }),
        { status: 200 },
      );
    };
    const adapter = new GoogleOAuthLoginAdapter({
      clientId: "client-id",
      clientSecret: "client-secret",
      fetch,
    });

    await expect(
      adapter.exchangeAuthorizationCode({
        code: "authorization-code",
        redirectUri: callbackUrl,
      }),
    ).resolves.toEqual({
      email: "user@example.com",
      emailVerified: true,
      name: "利用者",
    });
    expect(requests.map((request) => request.url)).toEqual([
      "https://oauth2.googleapis.com/token",
      "https://openidconnect.googleapis.com/v1/userinfo",
    ]);
    expect(requests[0]?.method).toBe("POST");
    expect(requests[0]?.headers.get("content-type")).toBe(
      "application/x-www-form-urlencoded",
    );
    expect(
      Object.fromEntries(new URLSearchParams(await requests[0].text())),
    ).toEqual({
      code: "authorization-code",
      client_id: "client-id",
      client_secret: "client-secret",
      redirect_uri: callbackUrl,
      grant_type: "authorization_code",
    });
    expect(requests[1]?.headers.get("authorization")).toBe(
      "Bearer access-token",
    );
  });

  it("preserves an unverified email as emailVerified false", async () => {
    let requestCount = 0;
    const adapter = new GoogleOAuthLoginAdapter({
      clientId: "client-id",
      clientSecret: "client-secret",
      fetch: async () => {
        requestCount += 1;
        return requestCount === 1
          ? new Response(JSON.stringify({ access_token: "access-token" }), {
              status: 200,
            })
          : new Response(
              JSON.stringify({
                email: "user@example.com",
                email_verified: false,
                name: "利用者",
              }),
              { status: 200 },
            );
      },
    });

    await expect(
      adapter.exchangeAuthorizationCode({
        code: "code",
        redirectUri: callbackUrl,
      }),
    ).resolves.toEqual({
      email: "user@example.com",
      emailVerified: false,
      name: "利用者",
    });
  });

  it("rejects a non-2xx token response", async () => {
    const adapter = new GoogleOAuthLoginAdapter({
      clientId: "client-id",
      clientSecret: "client-secret",
      fetch: async () => new Response("failed", { status: 500 }),
    });
    await expect(
      adapter.exchangeAuthorizationCode({
        code: "code",
        redirectUri: callbackUrl,
      }),
    ).rejects.toThrow();
  });

  it("rejects a non-2xx userinfo response", async () => {
    let requestCount = 0;
    const adapter = new GoogleOAuthLoginAdapter({
      clientId: "client-id",
      clientSecret: "client-secret",
      fetch: async () => {
        requestCount += 1;
        return requestCount === 1
          ? new Response(JSON.stringify({ access_token: "access-token" }), {
              status: 200,
            })
          : new Response("failed", { status: 502 });
      },
    });
    await expect(
      adapter.exchangeAuthorizationCode({
        code: "code",
        redirectUri: callbackUrl,
      }),
    ).rejects.toThrow();
  });
});
