import { Hono } from "hono";
import type {
  AppDependencies,
  Tenant,
} from "../../../domain/usecase/adapter-interface/ports.js";
import { tenantSettingsGet } from "../../../domain/usecase/tenantSettingsGet.js";
import { tenantSettingsUpdate } from "../../../domain/usecase/tenantSettingsUpdate.js";
import { cookieValue, requestBody, responseError } from "./routeSupport.js";
export const tenantSettingsRoutes = (dependencies: AppDependencies) => {
  const app = new Hono();
  app.get("/api/tenant-settings", async (c) => {
    try {
      return c.json(
        await tenantSettingsGet(
          dependencies,
          cookieValue(c.req.header("cookie") ?? "", "session"),
        ),
      );
    } catch (error) {
      return responseError(c, error);
    }
  });
  app.put("/api/tenant-settings", async (c) => {
    try {
      const body = await requestBody(c);
      const loginMethods = Array.isArray(body.loginMethods)
        ? body.loginMethods.filter(
            (value): value is "google" | "password" =>
              value === "google" || value === "password",
          )
        : [];
      return c.json(
        await tenantSettingsUpdate(
          dependencies,
          cookieValue(c.req.header("cookie") ?? "", "session"),
          {
            ipAddress: c.req.header("cf-connecting-ip") ?? null,
            loginMethods,
            allowedEmailDomain:
              typeof body.allowedEmailDomain === "string"
                ? body.allowedEmailDomain
                : null,
            totpRequired:
              typeof body.totpRequired === "boolean" ? body.totpRequired : null,
          } satisfies Pick<Tenant, "loginMethods" | "allowedEmailDomain"> & {
            totpRequired: boolean | null;
            ipAddress: string | null;
          },
        ),
      );
    } catch (error) {
      return responseError(c, error);
    }
  });
  return app;
};
