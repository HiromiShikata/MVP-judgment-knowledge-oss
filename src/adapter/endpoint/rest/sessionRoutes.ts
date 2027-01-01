import { Hono } from "hono";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import { authenticate } from "../../../domain/usecase/sessionAuth.js";
import { sessionCreate } from "../../../domain/usecase/sessionCreate.js";
import { sessionDelete } from "../../../domain/usecase/sessionDelete.js";
import { sessionGet } from "../../../domain/usecase/sessionGet.js";
import { sessionTenantUpdate } from "../../../domain/usecase/sessionTenantUpdate.js";
import { cookieValue, requestBody, responseError } from "./routeSupport.js";
export const sessionRoutes = (dependencies: AppDependencies) => {
  const app = new Hono();
  app.post("/api/session", async (c) => {
    try {
      const body = await requestBody(c);
      const result = await sessionCreate(dependencies, {
        email: typeof body.email === "string" ? body.email : "",
        password: typeof body.password === "string" ? body.password : "",
        ipAddress: c.req.header("cf-connecting-ip") ?? null,
      });
      const secure = new URL(c.req.url).protocol === "https:" ? " Secure" : "";
      if (result.kind === "challenge") {
        c.header(
          "set-cookie",
          `loginChallenge=${result.challengeToken}; HttpOnly; SameSite=Lax; Path=/${secure}`,
        );
        return c.json(
          result.purpose === "totp"
            ? { totpRequired: true, challengeToken: result.challengeToken }
            : {
                totpEnrollmentRequired: true,
                challengeToken: result.challengeToken,
              },
        );
      }
      c.header(
        "set-cookie",
        `session=${result.token}; HttpOnly; SameSite=Lax; Path=/${secure}`,
      );
      return c.json(result.user);
    } catch (error) {
      return responseError(c, error);
    }
  });
  app.get("/api/session", async (c) => {
    try {
      return c.json(
        await sessionGet(
          dependencies,
          cookieValue(c.req.header("cookie") ?? "", "session"),
        ),
      );
    } catch (error) {
      return responseError(c, error);
    }
  });
  app.delete("/api/session", async (c) => {
    try {
      const token = cookieValue(c.req.header("cookie") ?? "", "session");
      await authenticate(dependencies, token);
      await sessionDelete(dependencies, token);
      return new Response(null, { status: 204 });
    } catch (error) {
      return responseError(c, error);
    }
  });
  app.put("/api/session/tenant", async (c) => {
    try {
      const body = await requestBody(c);
      const result = await sessionTenantUpdate(
        dependencies,
        cookieValue(c.req.header("cookie") ?? "", "session"),
        typeof body.tenantId === "string" ? body.tenantId : "",
      );
      return c.json(result);
    } catch (error) {
      return responseError(c, error);
    }
  });
  return app;
};
