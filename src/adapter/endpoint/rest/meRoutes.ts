import { Hono } from "hono";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import { meGet } from "../../../domain/usecase/meGet.js";
import { meUpdate } from "../../../domain/usecase/meUpdate.js";
import { cookieValue, requestBody, responseError } from "./routeSupport.js";
export const meRoutes = (dependencies: AppDependencies) => {
  const app = new Hono();
  app.get("/api/me", async (c) => {
    try {
      return c.json(
        await meGet(
          dependencies,
          cookieValue(c.req.header("cookie") ?? "", "session"),
        ),
      );
    } catch (error) {
      return responseError(c, error);
    }
  });
  app.put("/api/me", async (c) => {
    try {
      const body = await requestBody(c);
      return c.json(
        await meUpdate(
          dependencies,
          cookieValue(c.req.header("cookie") ?? "", "session"),
          typeof body.name === "string" ? body.name : "",
        ),
      );
    } catch (error) {
      return responseError(c, error);
    }
  });
  return app;
};
