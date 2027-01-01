import { describe, expect, it } from "vitest";
import { call, createApiFixture, loginAs } from "./testSupport/apiFixture.js";

const googleLoginStub = {
  buildAuthorizationUrl: () => "https://accounts.example/authorize",
  exchangeAuthorizationCode: async () => ({
    email: "admin@example.com",
    emailVerified: true,
    name: "管理者",
  }),
};

const setup = async (googleLogin: typeof googleLoginStub | null) => {
  const { app } = await createApiFixture({ googleLogin });
  const cookie = await loginAs(
    app,
    "admin@example.com",
    "correct-password-123",
  );
  return { app, cookie };
};

describe("tenant login methods when Google login is available on the server", () => {
  it("reports whether the server can offer Google login", async () => {
    const cases: {
      googleLogin: typeof googleLoginStub | null;
      expected: boolean;
    }[] = [
      { googleLogin: null, expected: false },
      { googleLogin: googleLoginStub, expected: true },
    ];
    for (const { googleLogin, expected } of cases) {
      const { app, cookie } = await setup(googleLogin);
      const settings = await (
        await call(app, cookie, "GET", "/api/tenant-settings")
      ).json();
      expect(settings.googleLoginAvailable, String(expected)).toBe(expected);
    }
  });

  it("refuses to remove the password login when the server cannot offer Google login", async () => {
    const cases: {
      name: string;
      googleLogin: typeof googleLoginStub | null;
      loginMethods: string[];
      expectedStatus: number;
    }[] = [
      {
        name: "Google only, no Google on the server",
        googleLogin: null,
        loginMethods: ["google"],
        expectedStatus: 400,
      },
      {
        name: "password kept, no Google on the server",
        googleLogin: null,
        loginMethods: ["password"],
        expectedStatus: 200,
      },
      {
        name: "Google only, Google on the server",
        googleLogin: googleLoginStub,
        loginMethods: ["google"],
        expectedStatus: 200,
      },
    ];
    for (const testCase of cases) {
      const { app, cookie } = await setup(testCase.googleLogin);
      const response = await call(app, cookie, "PUT", "/api/tenant-settings", {
        loginMethods: testCase.loginMethods,
        allowedEmailDomain: null,
      });
      expect(response.status, testCase.name).toBe(testCase.expectedStatus);
      if (testCase.expectedStatus === 400)
        expect((await response.json()).error, testCase.name).toContain(
          "Google でのログインを使えない",
        );
    }
  });
});
