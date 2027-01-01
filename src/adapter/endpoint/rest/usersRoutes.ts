import { Hono } from "hono";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import { tenantOwnerNames } from "../../../domain/usecase/tenantOwnerNames.js";
import { userCreate } from "../../../domain/usecase/userCreate.js";
import { userList } from "../../../domain/usecase/userList.js";
import { userUpdate } from "../../../domain/usecase/userUpdate.js";
import { cookieValue, requestBody, responseError } from "./routeSupport.js";

const token = (cookie: string) => cookieValue(cookie, "session");
const text = (value: unknown) => (typeof value === "string" ? value : "");
const ids = (value: unknown) =>
  Array.isArray(value) && value.every((item) => typeof item === "string")
    ? value
    : [];
export const usersRoutes = (dependencies: AppDependencies) => {
  const app = new Hono();
  app.get("/api/tenant-owners", async (c) => {
    try {
      return c.json(
        await tenantOwnerNames(
          dependencies,
          token(c.req.header("cookie") ?? ""),
        ),
      );
    } catch (error) {
      return responseError(c, error);
    }
  });
  app.get("/api/users", async (c) => {
    try {
      return c.json(
        await userList(
          dependencies,
          token(c.req.header("cookie") ?? ""),
          c.req.query("q") ?? "",
          200,
          0,
        ),
      );
    } catch (error) {
      return responseError(c, error);
    }
  });
  app.post("/api/users", async (c) => {
    try {
      const body = await requestBody(c);
      return c.json(
        await userCreate(dependencies, token(c.req.header("cookie") ?? ""), {
          email: text(body.email),
          name: text(body.name),
          password: body.password === undefined ? null : text(body.password),
          roleIds: ids(body.roleIds),
          organizationIds: ids(body.organizationIds),
          viewableOrganizationIds: ids(body.viewableOrganizationIds),
          ipAddress: c.req.header("cf-connecting-ip") ?? null,
        }),
        201,
      );
    } catch (error) {
      return responseError(c, error);
    }
  });
  app.put("/api/users/:id", async (c) => {
    try {
      const body = await requestBody(c);
      return c.json(
        await userUpdate(
          dependencies,
          token(c.req.header("cookie") ?? ""),
          c.req.param("id"),
          {
            name: text(body.name),
            password: body.password === undefined ? null : text(body.password),
            roleIds: ids(body.roleIds),
            organizationIds: ids(body.organizationIds),
            viewableOrganizationIds: ids(body.viewableOrganizationIds),
            ipAddress: c.req.header("cf-connecting-ip") ?? null,
          },
        ),
      );
    } catch (error) {
      return responseError(c, error);
    }
  });
  return app;
};
