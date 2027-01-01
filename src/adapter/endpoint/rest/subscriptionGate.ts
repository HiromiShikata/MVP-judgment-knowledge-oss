import type { Context, MiddlewareHandler } from "hono";
import { tenantAccessMode } from "../../../domain/subscription/tenantAccessMode.js";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import {
  type AuthenticatedUser,
  authenticate,
} from "../../../domain/usecase/sessionAuth.js";
import { cookieValue } from "./routeSupport.js";

const matchesPrefix = (path: string, prefix: string) =>
  path === prefix || path.startsWith(`${prefix}/`);

const isUngated = (path: string) =>
  !path.startsWith("/api/") ||
  matchesPrefix(path, "/api/public") ||
  path === "/api/stripe/webhook";

const isAccountPath = (path: string) =>
  ["/api/session", "/api/me", "/api/subscription"].some((prefix) =>
    matchesPrefix(path, prefix),
  );

const isExportPath = (path: string) =>
  matchesPrefix(path, "/api/tenant-export");

const paymentRequired = (context: Context) =>
  context.json({ error: "Payment required" }, 402);

export const subscriptionGate =
  (dependencies: AppDependencies): MiddlewareHandler =>
  async (context, next) => {
    if (!dependencies.paidSaas.enabled) return next();
    const path = context.req.path;
    if (isUngated(path)) return next();

    let auth: AuthenticatedUser;
    try {
      auth = await authenticate(
        dependencies,
        cookieValue(context.req.header("cookie") ?? "", "session"),
      );
    } catch {
      return next();
    }
    const tenantId = auth.session.tenantId;
    if (tenantId === null) return next();

    const mode = tenantAccessMode(
      await dependencies.tenantSubscriptionRepository.findTenantSubscription(
        tenantId,
      ),
      dependencies.clock.now(),
    );
    if (mode === "full" || isAccountPath(path)) return next();
    if (mode === "exportOnly" && isExportPath(path)) {
      const roles = await dependencies.roleRepository.listRoles(tenantId);
      const isOwner = roles.some(
        (role) => role.kind === "owner" && auth.user.roleIds.includes(role.id),
      );
      if (isOwner) return next();
    }
    return paymentRequired(context);
  };
