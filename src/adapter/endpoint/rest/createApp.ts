import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import { AiDailyLimitExceededError } from "../../external/AiDailyLimitExceededError.js";
import { registerRoutes } from "./registerRoutes.js";

export const createApp = (dependencies: AppDependencies) => {
  const app = registerRoutes(dependencies);
  app.onError((error, c) => {
    if (error instanceof AiDailyLimitExceededError)
      return c.json(
        { error: error.message, resumeAt: error.resumeAt.toISOString() },
        429,
      );
    console.error(error);
    return c.text("Internal Server Error", 500);
  });
  return app;
};
