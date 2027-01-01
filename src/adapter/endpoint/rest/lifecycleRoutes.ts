import type { Hono } from "hono";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import { tenantExportConsultationAttachmentFileGet } from "../../../domain/usecase/lifecycle/tenantExportConsultationAttachmentFileGet.js";
import { tenantExportDocumentFileGet } from "../../../domain/usecase/lifecycle/tenantExportDocumentFileGet.js";
import { tenantExportGet } from "../../../domain/usecase/lifecycle/tenantExportGet.js";
import { paidSaasRoutes } from "./paidSaasRoutes.js";
import { cookieValue, responseError } from "./routeSupport.js";

export const lifecycleRoutes = (dependencies: AppDependencies): Hono =>
  paidSaasRoutes(dependencies, (app) => {
    const token = (cookie: string | undefined) =>
      cookieValue(cookie ?? "", "session");
    app.get("/api/tenant-export", async (c) => {
      try {
        const file = await tenantExportGet(dependencies, {
          token: token(c.req.header("cookie")),
          ipAddress: c.req.header("cf-connecting-ip") ?? null,
        });
        return new Response(JSON.stringify(file.data), {
          headers: {
            "content-type": "application/json; charset=utf-8",
            "content-disposition": `attachment; filename="${file.fileName}"`,
          },
        });
      } catch (error) {
        return responseError(c, error);
      }
    });
    app.get("/api/tenant-export/documents/:id", async (c) => {
      try {
        const file = await tenantExportDocumentFileGet(dependencies, {
          token: token(c.req.header("cookie")),
          documentId: c.req.param("id"),
          ipAddress: c.req.header("cf-connecting-ip") ?? null,
        });
        return new Response(file.bytes as unknown as BodyInit, {
          headers: {
            "content-type": "application/pdf",
            "content-disposition": `attachment; filename="${file.fileName}"`,
          },
        });
      } catch (error) {
        return responseError(c, error);
      }
    });
    app.get("/api/tenant-export/consultation-attachments/:id", async (c) => {
      try {
        const file = await tenantExportConsultationAttachmentFileGet(
          dependencies,
          {
            token: token(c.req.header("cookie")),
            attachmentId: c.req.param("id"),
            ipAddress: c.req.header("cf-connecting-ip") ?? null,
          },
        );
        return new Response(file.bytes as unknown as BodyInit, {
          headers: {
            "content-type": file.mediaType,
            "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
          },
        });
      } catch (error) {
        return responseError(c, error);
      }
    });
    return app;
  });
