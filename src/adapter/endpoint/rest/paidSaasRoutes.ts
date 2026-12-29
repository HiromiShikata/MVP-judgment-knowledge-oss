import { Hono } from "hono";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";

export const paidSaasRoutes = (
  dependencies: AppDependencies,
  register: (app: Hono) => Hono,
): Hono => {
  const app = new Hono();
  if (dependencies.paidSaas.enabled) return register(app);
  return app;
};
