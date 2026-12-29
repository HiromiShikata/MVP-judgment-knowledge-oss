import type { Context } from "hono";
import { BadRequestError } from "../../../domain/entity/DomainError.js";
import {
  confirmPasswordReset,
  requestPasswordReset,
} from "../../../domain/usecase/accountSecurity/passwordReset.js";
import {
  confirmTotpEnrollment,
  disableTotp,
  type EnrollmentActor,
  startTotpEnrollment,
} from "../../../domain/usecase/accountSecurity/totpEnrollment.js";
import { verifyTotpLogin } from "../../../domain/usecase/accountSecurity/totpLogin.js";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import { paidSaasRoutes } from "./paidSaasRoutes.js";
import { cookieValue, requestBody, responseError } from "./routeSupport.js";

const stringField = (body: Record<string, unknown>, key: string): string => {
  const value = body[key];
  if (typeof value !== "string") throw new BadRequestError();
  return value;
};

const enrollmentActor = (
  c: Context,
  body: Record<string, unknown>,
): EnrollmentActor => {
  const cookie = c.req.header("cookie") ?? "";
  const challengeToken =
    typeof body.challengeToken === "string" && body.challengeToken !== ""
      ? body.challengeToken
      : cookieValue(cookie, "loginChallenge");
  if (challengeToken !== "") return { kind: "challenge", challengeToken };
  return { kind: "session", token: cookieValue(cookie, "session") };
};

const setSessionCookie = (c: Context, token: string) => {
  const secure = new URL(c.req.url).protocol === "https:" ? " Secure" : "";
  c.header(
    "set-cookie",
    `session=${token}; HttpOnly; SameSite=Lax; Path=/${secure}`,
    { append: true },
  );
  c.header(
    "set-cookie",
    `loginChallenge=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`,
    { append: true },
  );
};

export const accountSecurityRoutes = (dependencies: AppDependencies) =>
  paidSaasRoutes(dependencies, (app) => {
    app.post("/api/public/password-reset-requests", async (c) => {
      try {
        await requestPasswordReset(dependencies, {
          email: stringField(await requestBody(c), "email"),
        });
        return c.json({ status: "accepted" }, 202);
      } catch (error) {
        return responseError(c, error);
      }
    });

    app.post("/api/public/password-resets", async (c) => {
      try {
        const body = await requestBody(c);
        await confirmPasswordReset(dependencies, {
          token: stringField(body, "token"),
          password: stringField(body, "password"),
          ipAddress: c.req.header("cf-connecting-ip") ?? null,
        });
        return c.body(null, 204);
      } catch (error) {
        return responseError(c, error);
      }
    });

    app.post("/api/me/totp", async (c) => {
      try {
        const body = await requestBody(c);
        return c.json(
          await startTotpEnrollment(dependencies, enrollmentActor(c, body)),
        );
      } catch (error) {
        return responseError(c, error);
      }
    });

    app.post("/api/me/totp/confirm", async (c) => {
      try {
        const body = await requestBody(c);
        const result = await confirmTotpEnrollment(
          dependencies,
          enrollmentActor(c, body),
          {
            code: stringField(body, "code"),
            ipAddress: c.req.header("cf-connecting-ip") ?? null,
          },
        );
        if (result.login) setSessionCookie(c, result.login.token);
        return c.json({ recoveryCodes: result.recoveryCodes });
      } catch (error) {
        return responseError(c, error);
      }
    });

    app.delete("/api/me/totp", async (c) => {
      try {
        const body = await requestBody(c);
        await disableTotp(dependencies, {
          token: cookieValue(c.req.header("cookie") ?? "", "session"),
          password: stringField(body, "password"),
          ipAddress: c.req.header("cf-connecting-ip") ?? null,
        });
        return c.body(null, 204);
      } catch (error) {
        return responseError(c, error);
      }
    });

    app.post("/api/session/totp", async (c) => {
      try {
        const body = await requestBody(c);
        const cookie = c.req.header("cookie") ?? "";
        const login = await verifyTotpLogin(dependencies, {
          challengeToken:
            typeof body.challengeToken === "string" &&
            body.challengeToken !== ""
              ? body.challengeToken
              : cookieValue(cookie, "loginChallenge"),
          code: stringField(body, "code"),
        });
        setSessionCookie(c, login.token);
        return c.json(login.user);
      } catch (error) {
        return responseError(c, error);
      }
    });

    return app;
  });
