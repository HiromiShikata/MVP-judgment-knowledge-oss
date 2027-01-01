import type { Hono } from "hono";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import { auditLogList } from "../../../domain/usecase/audit/auditLogList.js";
import { paidSaasRoutes } from "./paidSaasRoutes.js";
import { cookieValue, responseError } from "./routeSupport.js";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

const parseLimit = (value: string | undefined): number | null => {
  if (value === undefined) return DEFAULT_LIMIT;
  if (!/^\d+$/u.test(value)) return null;
  const limit = Number(value);
  return limit >= 1 && limit <= MAX_LIMIT ? limit : null;
};

const parseBefore = (value: string | undefined): Date | null | "invalid" => {
  if (value === undefined || value === "") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "invalid" : date;
};

export const auditRoutes = (dependencies: AppDependencies): Hono =>
  paidSaasRoutes(dependencies, (app) => {
    app.get("/api/audit-log", async (c) => {
      try {
        const limit = parseLimit(c.req.query("limit"));
        const before = parseBefore(c.req.query("before"));
        const beforeEntryId = c.req.query("beforeEntryId") || null;
        if (
          limit === null ||
          before === "invalid" ||
          (beforeEntryId !== null && before === null)
        )
          return c.json({ error: "Invalid audit log query" }, 400);
        return c.json(
          await auditLogList(
            dependencies,
            cookieValue(c.req.header("cookie") ?? "", "session"),
            { before, beforeEntryId, limit },
          ),
        );
      } catch (error) {
        return responseError(c, error);
      }
    });
    return app;
  });
