import { Hono } from "hono";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import { csvImportCreate } from "../../../domain/usecase/csvImportCreate.js";
import { cookieValue, requestBody, responseError } from "./routeSupport.js";
export const csvImportRoutes = (dependencies: AppDependencies) => {
  const app = new Hono();
  app.post("/api/csv-imports", async (c) => {
    try {
      const body = await requestBody(c);
      const kind = body.kind === "organizations" ? "organizations" : "users";
      return c.json(
        await csvImportCreate(
          dependencies,
          cookieValue(c.req.header("cookie") ?? "", "session"),
          {
            kind,
            content: typeof body.content === "string" ? body.content : "",
            ipAddress: c.req.header("cf-connecting-ip") ?? null,
          },
        ),
      );
    } catch (error) {
      return responseError(c, error);
    }
  });
  return app;
};
