import { describe, expect, it } from "vitest";
import { createApiFixture } from "./testSupport/apiFixture.js";

describe("GET /api/auth/google", () => {
  it.each([
    { configured: false, googleLogin: null },
    {
      configured: true,
      googleLogin: {
        buildAuthorizationUrl: () => "https://accounts.example/authorize",
        exchangeAuthorizationCode: async () => ({
          email: "admin@example.com",
          emailVerified: true,
          name: "管理者",
        }),
      },
    },
  ])(
    "reports whether Google login is configured: $configured",
    async ({ configured, googleLogin }) => {
      const { app } = await createApiFixture({ googleLogin });

      const response = await app.request("https://app.example/api/auth/google");

      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toContain(
        "application/json",
      );
      expect(await response.json()).toEqual({ configured });
    },
  );
});
