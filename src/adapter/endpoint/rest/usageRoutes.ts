import type { Hono } from "hono";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import { paidSaasRoutes } from "./paidSaasRoutes.js";

export const usageRoutes = (dependencies: AppDependencies): Hono =>
  paidSaasRoutes(dependencies, (app) => app);
