import { Hono } from "hono";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";

export const productRoutes = (dependencies: AppDependencies) => {
  const app = new Hono();
  app.get("/api/public/product", (c) =>
    c.json({
      productName: dependencies.paidSaas.productName,
      paidSaasEnabled: dependencies.paidSaas.enabled,
    }),
  );
  return app;
};
