import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import { registerRoutes } from "./registerRoutes.js";

export const createApp = (dependencies: AppDependencies) =>
  registerRoutes(dependencies);
