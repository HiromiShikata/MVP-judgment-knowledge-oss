import { Hono } from "hono";
import type {
  AppDependencies,
  PermissionCode,
} from "../../../domain/usecase/adapter-interface/ports.js";
import { availablePermissions } from "../../../domain/usecase/permissionList.js";
import { roleCreate } from "../../../domain/usecase/roleCreate.js";
import { roleDelete } from "../../../domain/usecase/roleDelete.js";
import { roleGet } from "../../../domain/usecase/roleGet.js";
import { roleList } from "../../../domain/usecase/roleList.js";
import { roleUpdate } from "../../../domain/usecase/roleUpdate.js";
import { cookieValue, requestBody, responseError } from "./routeSupport.js";

const text = (value: unknown) => (typeof value === "string" ? value : "");
const permissions = (enabled: boolean, value: unknown): PermissionCode[] => {
  const codes = availablePermissions(enabled).map(([code]) => code);
  return Array.isArray(value)
    ? value.filter(
        (item): item is PermissionCode =>
          typeof item === "string" && codes.some((code) => code === item),
      )
    : [];
};
export const rolesRoutes = (dependencies: AppDependencies) => {
  const app = new Hono();
  const token = (cookie: string) => cookieValue(cookie, "session");
  app.get("/api/roles", async (c) => {
    try {
      return c.json(
        await roleList(dependencies, token(c.req.header("cookie") ?? "")),
      );
    } catch (error) {
      return responseError(c, error);
    }
  });
  app.get("/api/roles/:id", async (c) => {
    try {
      return c.json(
        await roleGet(
          dependencies,
          token(c.req.header("cookie") ?? ""),
          c.req.param("id"),
        ),
      );
    } catch (error) {
      return responseError(c, error);
    }
  });
  app.post("/api/roles", async (c) => {
    try {
      const body = await requestBody(c);
      return c.json(
        await roleCreate(dependencies, token(c.req.header("cookie") ?? ""), {
          name: text(body.name),
          permissions: permissions(
            dependencies.paidSaas.enabled,
            body.permissions,
          ),
          ipAddress: c.req.header("cf-connecting-ip") ?? null,
        }),
        201,
      );
    } catch (error) {
      return responseError(c, error);
    }
  });
  app.put("/api/roles/:id", async (c) => {
    try {
      const body = await requestBody(c);
      return c.json(
        await roleUpdate(
          dependencies,
          token(c.req.header("cookie") ?? ""),
          c.req.param("id"),
          {
            name: text(body.name),
            permissions: permissions(
              dependencies.paidSaas.enabled,
              body.permissions,
            ),
            ipAddress: c.req.header("cf-connecting-ip") ?? null,
          },
        ),
      );
    } catch (error) {
      return responseError(c, error);
    }
  });
  app.delete("/api/roles/:id", async (c) => {
    try {
      await roleDelete(
        dependencies,
        token(c.req.header("cookie") ?? ""),
        c.req.param("id"),
        c.req.header("cf-connecting-ip") ?? null,
      );
      return new Response(null, { status: 204 });
    } catch (error) {
      return responseError(c, error);
    }
  });
  return app;
};
