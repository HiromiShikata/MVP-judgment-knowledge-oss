import { Hono } from "hono";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import { permissionList } from "../../../domain/usecase/permissionList.js";
import { cookieValue, responseError } from "./routeSupport.js";
export const permissionsRoutes = (dependencies: AppDependencies) => {
  const app = new Hono();
  app.get("/api/permissions", async (c) => {
    try {
      return c.json(
        await permissionList(
          dependencies,
          cookieValue(c.req.header("cookie") ?? "", "session"),
        ),
      );
    } catch (error) {
      return responseError(c, error);
    }
  });
  return app;
};
