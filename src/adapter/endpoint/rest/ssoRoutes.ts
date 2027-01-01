import type { Hono } from "hono";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import { ssoConnectionDelete } from "../../../domain/usecase/sso/ssoConnectionDelete.js";
import { ssoConnectionGet } from "../../../domain/usecase/sso/ssoConnectionGet.js";
import { ssoConnectionSave } from "../../../domain/usecase/sso/ssoConnectionSave.js";
import { ssoLoginCallback } from "../../../domain/usecase/sso/ssoLoginCallback.js";
import { ssoLoginStart } from "../../../domain/usecase/sso/ssoLoginStart.js";
import { paidSaasRoutes } from "./paidSaasRoutes.js";
import { cookieValue, requestBody, responseError } from "./routeSupport.js";

const LOGIN_ATTEMPT_MAX_AGE_SECONDS = 600;

export const ssoRoutes = (dependencies: AppDependencies): Hono =>
  paidSaasRoutes(dependencies, (app) => {
    const sessionToken = (cookie: string | undefined) =>
      cookieValue(cookie ?? "", "session");

    app.get("/api/tenant-oidc-connection", async (c) => {
      try {
        return c.json(
          await ssoConnectionGet(
            dependencies,
            sessionToken(c.req.header("cookie")),
          ),
        );
      } catch (error) {
        return responseError(c, error);
      }
    });

    app.put("/api/tenant-oidc-connection", async (c) => {
      try {
        const body = await requestBody(c);
        return c.json(
          await ssoConnectionSave(
            dependencies,
            sessionToken(c.req.header("cookie")),
            {
              issuer: typeof body.issuer === "string" ? body.issuer : "",
              clientId: typeof body.clientId === "string" ? body.clientId : "",
              clientSecret:
                typeof body.clientSecret === "string" &&
                body.clientSecret !== ""
                  ? body.clientSecret
                  : null,
              enabled: body.enabled === true,
              ipAddress: c.req.header("cf-connecting-ip") ?? null,
            },
          ),
        );
      } catch (error) {
        return responseError(c, error);
      }
    });

    app.delete("/api/tenant-oidc-connection", async (c) => {
      try {
        await ssoConnectionDelete(
          dependencies,
          sessionToken(c.req.header("cookie")),
          { ipAddress: c.req.header("cf-connecting-ip") ?? null },
        );
        return c.body(null, 204);
      } catch (error) {
        return responseError(c, error);
      }
    });

    app.get("/api/auth/oidc/start", async (c) => {
      try {
        const started = await ssoLoginStart(dependencies, {
          email: c.req.query("email") ?? "",
        });
        if (started.kind === "notConfigured") {
          c.header(
            "location",
            `${dependencies.paidSaas.appBaseUrl.replace(/\/+$/u, "")}/login?error=sso`,
          );
          return c.body(null, 302);
        }
        c.header(
          "set-cookie",
          `oidc_state=${started.state}; HttpOnly; Secure; SameSite=Lax; Path=/api/auth/oidc; Max-Age=${LOGIN_ATTEMPT_MAX_AGE_SECONDS}`,
        );
        c.header("location", started.authorizationUrl);
        return c.body(null, 302);
      } catch (error) {
        return responseError(c, error);
      }
    });

    app.get("/api/auth/oidc/callback", async (c) => {
      try {
        const result = await ssoLoginCallback(dependencies, {
          code: c.req.query("code") ?? "",
          state: c.req.query("state") ?? "",
          bindingState: cookieValue(c.req.header("cookie") ?? "", "oidc_state"),
        });
        c.header(
          "set-cookie",
          "oidc_state=; HttpOnly; Secure; SameSite=Lax; Path=/api/auth/oidc; Max-Age=0",
        );
        if (result.kind === "challenge") {
          c.header(
            "set-cookie",
            `loginChallenge=${result.challengeToken}; HttpOnly; SameSite=Lax; Path=/; Secure`,
            { append: true },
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
          { append: true },
        );
        c.header("location", "/");
        return c.body(null, 302);
      } catch (error) {
        console.error(
          "OIDC sign-in failed",
          error instanceof Error ? error.message : "unknown error",
        );
        c.header("location", "/login?error=sso");
        return c.body(null, 302);
      }
    });
    return app;
  });
