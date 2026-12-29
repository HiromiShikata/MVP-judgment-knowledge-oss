import { Hono } from "hono";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import { tenantCreate } from "../../../domain/usecase/tenantCreate.js";
import { tenantList } from "../../../domain/usecase/tenantList.js";
import { cookieValue, requestBody, responseError } from "./routeSupport.js";
export const tenantsRoutes = (dependencies: AppDependencies) => {
  const app = new Hono();
  app.get("/api/tenants", async (c) => {
    try {
      return c.json(
        await tenantList(
          dependencies,
          cookieValue(c.req.header("cookie") ?? "", "session"),
        ),
      );
    } catch (error) {
      return responseError(c, error);
    }
  });
  app.post("/api/tenants", async (c) => {
    try {
      const body = await requestBody(c);
      return c.json(
        await tenantCreate(
          dependencies,
          cookieValue(c.req.header("cookie") ?? "", "session"),
          {
            name: typeof body.name === "string" ? body.name : "",
            ownerEmail:
              typeof body.ownerEmail === "string" ? body.ownerEmail : "",
            ownerName: typeof body.ownerName === "string" ? body.ownerName : "",
            ownerPassword:
              typeof body.ownerPassword === "string"
                ? body.ownerPassword
                : undefined,
          },
        ),
        201,
      );
    } catch (error) {
      return responseError(c, error);
    }
  });
  return app;
};
