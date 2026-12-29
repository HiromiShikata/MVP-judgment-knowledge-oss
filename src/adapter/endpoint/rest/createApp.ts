import { HTTPException } from "hono/http-exception";
import { routePath } from "hono/route";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import { errorNotificationNotify } from "../../../domain/usecase/errorNotification/errorNotificationNotify.js";
import { registerRoutes } from "./registerRoutes.js";

export const createApp = (dependencies: AppDependencies) =>
  registerRoutes(dependencies).onError(async (error, c) => {
    if (error instanceof HTTPException) return error.getResponse();
    console.error(error);
    await errorNotificationNotify(dependencies, {
      error,
      routePattern: routePath(c, -1),
    });
    return c.text("Internal Server Error", 500);
  });
