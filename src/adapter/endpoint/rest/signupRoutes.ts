import type { Hono } from "hono";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import { legalDocumentGet } from "../../../domain/usecase/signup/legalDocumentGet.js";
import { signupCreate } from "../../../domain/usecase/signup/signupCreate.js";
import { signupOfferingGet } from "../../../domain/usecase/signup/signupOfferingGet.js";
import { signupRequestCreate } from "../../../domain/usecase/signup/signupRequestCreate.js";
import { termsAgreementCreate } from "../../../domain/usecase/signup/termsAgreementCreate.js";
import { paidSaasRoutes } from "./paidSaasRoutes.js";
import { cookieValue, requestBody, responseError } from "./routeSupport.js";

const textField = (value: unknown): string =>
  typeof value === "string" ? value : "";

export const signupRoutes = (dependencies: AppDependencies): Hono =>
  paidSaasRoutes(dependencies, (app) => {
    app.get("/api/public/plans", async (c) => {
      try {
        return c.json(await signupOfferingGet(dependencies));
      } catch (error) {
        return responseError(c, error);
      }
    });
    app.get("/api/public/legal/:kind", async (c) => {
      try {
        return c.json(
          await legalDocumentGet(dependencies, c.req.param("kind")),
        );
      } catch (error) {
        return responseError(c, error);
      }
    });
    app.post("/api/public/signup-requests", async (c) => {
      try {
        const body = await requestBody(c);
        await signupRequestCreate(dependencies, {
          email: textField(body.email),
        });
        return c.json({ accepted: true }, 202);
      } catch (error) {
        return responseError(c, error);
      }
    });
    app.post("/api/public/signups", async (c) => {
      try {
        const body = await requestBody(c);
        const result = await signupCreate(dependencies, {
          token: textField(body.token),
          tenantName: textField(body.tenantName),
          userName: textField(body.userName),
          password: textField(body.password),
          termsOfServiceVersion: textField(body.termsOfServiceVersion),
          privacyPolicyVersion: textField(body.privacyPolicyVersion),
          ipAddress: c.req.header("cf-connecting-ip") ?? null,
        });
        const secure =
          new URL(c.req.url).protocol === "https:" ? " Secure" : "";
        c.header(
          "set-cookie",
          `session=${result.token}; HttpOnly; SameSite=Lax; Path=/${secure}`,
        );
        return c.json(result.user, 201);
      } catch (error) {
        return responseError(c, error);
      }
    });
    app.post("/api/subscription/terms-agreements", async (c) => {
      try {
        const body = await requestBody(c);
        const agreement = await termsAgreementCreate(dependencies, {
          sessionToken: cookieValue(c.req.header("cookie") ?? "", "session"),
          termsOfServiceVersion: textField(body.termsOfServiceVersion),
          privacyPolicyVersion: textField(body.privacyPolicyVersion),
          ipAddress: c.req.header("cf-connecting-ip") ?? null,
        });
        return c.json(agreement, 201);
      } catch (error) {
        return responseError(c, error);
      }
    });
    return app;
  });
