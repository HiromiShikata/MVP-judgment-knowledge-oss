import type { Context, Hono } from "hono";
import { DomainError } from "../../../domain/entity/DomainError.js";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import { checkoutSessionCreate } from "../../../domain/usecase/billing/checkoutSessionCreate.js";
import { portalSessionCreate } from "../../../domain/usecase/billing/portalSessionCreate.js";
import { stripeWebhookHandle } from "../../../domain/usecase/billing/stripeWebhookHandle.js";
import { subscriptionInvoiceUrlFind } from "../../../domain/usecase/billing/subscriptionInvoiceUrlFind.js";
import { subscriptionView } from "../../../domain/usecase/billing/subscriptionView.js";
import { errorNotificationNotify } from "../../../domain/usecase/errorNotification/errorNotificationNotify.js";
import { paidSaasRoutes } from "./paidSaasRoutes.js";
import { cookieValue, requestBody, responseError } from "./routeSupport.js";

const sessionToken = (context: Context) =>
  cookieValue(context.req.header("cookie") ?? "", "session");

export const billingRoutes = (dependencies: AppDependencies): Hono =>
  paidSaasRoutes(dependencies, (app) => {
    app.get("/api/subscription", async (c) => {
      try {
        return c.json(await subscriptionView(dependencies, sessionToken(c)));
      } catch (error) {
        return responseError(c, error);
      }
    });
    app.post("/api/subscription/checkout-sessions", async (c) => {
      try {
        const body = await requestBody(c);
        return c.json(
          await checkoutSessionCreate(dependencies, {
            token: sessionToken(c),
            planCode: typeof body.planCode === "string" ? body.planCode : "",
            ipAddress: c.req.header("cf-connecting-ip") ?? null,
          }),
        );
      } catch (error) {
        return responseError(c, error);
      }
    });
    app.post("/api/subscription/portal-sessions", async (c) => {
      try {
        return c.json(
          await portalSessionCreate(dependencies, {
            token: sessionToken(c),
            ipAddress: c.req.header("cf-connecting-ip") ?? null,
          }),
        );
      } catch (error) {
        return responseError(c, error);
      }
    });
    app.post("/api/subscription/invoice-url", async (c) => {
      try {
        return c.json(
          await subscriptionInvoiceUrlFind(dependencies, {
            token: sessionToken(c),
          }),
        );
      } catch (error) {
        return responseError(c, error);
      }
    });
    app.post("/api/stripe/webhook", async (c) => {
      try {
        const outcome = await stripeWebhookHandle(dependencies, {
          rawBody: await c.req.text(),
          signature: c.req.header("stripe-signature") ?? "",
        });
        return c.json({ received: true, outcome });
      } catch (error) {
        if (error instanceof DomainError && error.status !== "unavailable")
          return responseError(c, error);
        console.error(
          "Stripe webhook handling failed",
          error instanceof Error ? error.message : "unknown",
        );
        await errorNotificationNotify(dependencies, {
          error,
          routePattern: "/api/stripe/webhook",
        });
        if (error instanceof DomainError) return responseError(c, error);
        return c.json({ error: "Internal Server Error" }, 500);
      }
    });
    return app;
  });
