import { Hono } from "hono";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import { googleLoginAvailabilityGet } from "../../../domain/usecase/googleLoginAvailabilityGet.js";
import { googleLoginCallback } from "../../../domain/usecase/googleLoginCallback.js";
import { googleLoginStart } from "../../../domain/usecase/googleLoginStart.js";
import { cookieValue, responseError } from "./routeSupport.js";
export const googleLoginRoutes = (dependencies: AppDependencies) => {
  const app = new Hono();
  app.get("/api/auth/google", (c) =>
    c.json(googleLoginAvailabilityGet(dependencies)),
  );
  app.get("/api/auth/google/start", (c) => {
    try {
      const state = googleLoginStart(
        dependencies,
        new URL("/api/auth/google/callback", c.req.url).toString(),
      );
      c.header(
        "set-cookie",
        `google_state=${state.state}; HttpOnly; SameSite=Lax; Path=/`,
      );
      c.header("location", state.location);
      return c.body(null, 302);
    } catch (error) {
      return responseError(c, error);
    }
  });
  app.get("/api/auth/google/callback", async (c) => {
    if (!dependencies.googleLogin)
      return c.json({ error: "Service Unavailable" }, 503);
    try {
      if (
        c.req.query("state") !==
        cookieValue(c.req.header("cookie") ?? "", "google_state")
      )
        throw new Error("invalid");
      const result = await googleLoginCallback(dependencies, {
        code: c.req.query("code") ?? "",
        redirectUri: new URL("/api/auth/google/callback", c.req.url).toString(),
      });
      if (result.kind === "challenge") {
        c.header(
          "set-cookie",
          `loginChallenge=${result.challengeToken}; HttpOnly; SameSite=Lax; Path=/; Secure`,
        );
        c.header(
          "location",
          result.purpose === "totp"
            ? "/login/second-factor"
            : "/login/enrollment",
        );
        return c.body(null, 302);
      }
      c.header(
        "set-cookie",
        `session=${result.token}; HttpOnly; SameSite=Lax; Path=/; Secure`,
      );
      c.header("location", "/");
      return c.body(null, 302);
    } catch {
      c.header("location", "/login?error=google");
      return c.body(null, 302);
    }
  });
  return app;
};
