import { Hono } from "hono";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import { organizationCreate } from "../../../domain/usecase/organizationCreate.js";
import { organizationList } from "../../../domain/usecase/organizationList.js";
import { organizationUpdate } from "../../../domain/usecase/organizationUpdate.js";
import { cookieValue, requestBody, responseError } from "./routeSupport.js";

const text = (value: unknown) => (typeof value === "string" ? value : "");
export const organizationsRoutes = (dependencies: AppDependencies) => {
  const app = new Hono();
  const token = (cookie: string) => cookieValue(cookie, "session");
  app.get("/api/organizations", async (c) => {
    try {
      return c.json(
        await organizationList(
          dependencies,
          token(c.req.header("cookie") ?? ""),
          c.req.query("q") ?? "",
          200,
          0,
        ),
      );
    } catch (error) {
      return responseError(c, error);
    }
  });
  app.post("/api/organizations", async (c) => {
    try {
      const body = await requestBody(c);
      return c.json(
        await organizationCreate(
          dependencies,
          token(c.req.header("cookie") ?? ""),
          text(body.name),
          c.req.header("cf-connecting-ip") ?? null,
        ),
        201,
      );
    } catch (error) {
      return responseError(c, error);
    }
  });
  app.put("/api/organizations/:id", async (c) => {
    try {
      const body = await requestBody(c);
      return c.json(
        await organizationUpdate(
          dependencies,
          token(c.req.header("cookie") ?? ""),
          c.req.param("id"),
          text(body.name),
          c.req.header("cf-connecting-ip") ?? null,
        ),
      );
    } catch (error) {
      return responseError(c, error);
    }
  });
  return app;
};
