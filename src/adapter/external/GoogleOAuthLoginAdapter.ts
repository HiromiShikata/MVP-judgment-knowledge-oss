import type { GoogleLoginPort } from "../../domain/usecase/adapter-interface/ports.js";
export class GoogleOAuthLoginAdapter implements GoogleLoginPort {
  private readonly fetcher: typeof fetch;
  constructor(
    private readonly input: {
      clientId: string;
      clientSecret: string;
      fetch?: typeof fetch;
    },
  ) {
    this.fetcher = input.fetch ?? globalThis.fetch;
  }
  buildAuthorizationUrl(input: { state: string; redirectUri: string }) {
    const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    u.searchParams.set("client_id", this.input.clientId);
    u.searchParams.set("redirect_uri", input.redirectUri);
    u.searchParams.set("response_type", "code");
    u.searchParams.set("scope", "openid email profile");
    u.searchParams.set("state", input.state);
    return u.toString();
  }
  async exchangeAuthorizationCode(input: {
    code: string;
    redirectUri: string;
  }) {
    const body = new URLSearchParams({
      code: input.code,
      client_id: this.input.clientId,
      client_secret: this.input.clientSecret,
      redirect_uri: input.redirectUri,
      grant_type: "authorization_code",
    });
    const token = await this.fetcher("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
    });
    if (!token.ok) throw new Error(`Google token response ${token.status}`);
    const tokenJson = (await token.json()) as { access_token?: string };
    if (!tokenJson.access_token) throw new Error("Google token missing");
    const response = await this.fetcher(
      "https://openidconnect.googleapis.com/v1/userinfo",
      { headers: { authorization: `Bearer ${tokenJson.access_token}` } },
    );
    if (!response.ok)
      throw new Error(`Google userinfo response ${response.status}`);
    const user = (await response.json()) as {
      email?: string;
      email_verified?: boolean;
      name?: string;
    };
    if (!user.email || !user.name) throw new Error("Google userinfo invalid");
    return {
      email: user.email,
      emailVerified: user.email_verified === true,
      name: user.name,
    };
  }
}
