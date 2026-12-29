import type { Context } from "hono";
import { Hono } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { JudgmentCase } from "../../../domain/entity/JudgmentCase.js";
import type { User } from "../../../domain/entity/User.js";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import { documentUpdateStatus } from "../../../domain/usecase/documentUpdateStatus.js";
import { authenticate } from "../../../domain/usecase/sessionAuth.js";
import { tenantUsageRun } from "../../../domain/usecase/usage/tenantUsageRun.js";
import { UsageLimitError } from "../../../domain/usecase/usage/UsageLimitError.js";
import { accountSecurityRoutes } from "./accountSecurityRoutes.js";
import { auditRoutes } from "./auditRoutes.js";
import { billingRoutes } from "./billingRoutes.js";
import { csvImportRoutes } from "./csvImportRoutes.js";
import { googleLoginRoutes } from "./googleLoginRoutes.js";
import { lifecycleRoutes } from "./lifecycleRoutes.js";
import { meRoutes } from "./meRoutes.js";
import { organizationsRoutes } from "./organizationsRoutes.js";
import { permissionsRoutes } from "./permissionsRoutes.js";
import { productRoutes } from "./productRoutes.js";
import { rolesRoutes } from "./rolesRoutes.js";
import { responseError } from "./routeSupport.js";
import { sessionRoutes } from "./sessionRoutes.js";
import { signupRoutes } from "./signupRoutes.js";
import { ssoRoutes } from "./ssoRoutes.js";
import { subscriptionGate } from "./subscriptionGate.js";
import { tenantSettingsRoutes } from "./tenantSettingsRoutes.js";
import { tenantsRoutes } from "./tenantsRoutes.js";
import { usageRoutes } from "./usageRoutes.js";
import { usersRoutes } from "./usersRoutes.js";

type JsonBody = Record<string, unknown>;
const json = (c: Context, value: unknown, status: ContentfulStatusCode = 200) =>
  c.json(value, status);
const body = async (c: Context): Promise<JsonBody> => {
  try {
    const value: unknown = await c.req.json();
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as JsonBody)
      : {};
  } catch {
    return {};
  }
};
const token = (c: Context) =>
  c.req.header("cookie")?.match(/session=([^;]+)/)?.[1] ?? "";
const numberValue = (value: string | undefined, fallback: number) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};
export const registerRoutes = (d: AppDependencies): Hono => {
  const app = new Hono();
  const auth = async (c: Context) => {
    try {
      return await authenticate(d, token(c));
    } catch {
      return null;
    }
  };
  const tenant = async (c: Context) => {
    const current = await auth(c);
    return current?.session.tenantId
      ? d.tenantRepository.findTenantById(current.session.tenantId)
      : null;
  };
  const permissions = async (user: User) => {
    const roles = await d.roleRepository.listRoles(user.tenantId);
    return roles.some(
      (role) => user.roleIds.includes(role.id) && role.kind === "superAdmin",
    )
      ? ["manageTenants"]
      : [
          ...new Set(
            roles
              .filter((role) => user.roleIds.includes(role.id))
              .flatMap((role) => role.permissions),
          ),
        ];
  };
  const permitted = async (c: Context, permission: string) => {
    const current = await auth(c);
    if (!current)
      return {
        response: json(c, { error: "Unauthorized" }, 401),
        current: null,
      };
    const values = await permissions(current.user);
    if (!values.includes(permission) && !values.includes("manageTenants"))
      return { response: json(c, { error: "Forbidden" }, 403), current };
    return { response: null, current };
  };
  const organizationName = async (tenantId: string, id: string) =>
    (await d.organizationRepository.findOrganizationById(tenantId, id))?.name ??
    "";
  const shape = async (item: JudgmentCase) => ({
    id: item.id,
    situation: item.situation,
    decision: item.decision,
    reason: item.reason,
    deciders: await Promise.all(
      item.deciders.map(async (decider) => ({
        name: decider.name,
        organizationName: await organizationName(
          item.tenantId,
          decider.organizationId,
        ),
      })),
    ),
    criteria: await Promise.all(
      item.criteriaIds.map(async (id) => {
        const criterion =
          await d.judgmentCriterionRepository.findJudgmentCriterionById(
            item.tenantId,
            id,
          );
        return { id, name: criterion?.name ?? "" };
      }),
    ),
    citation: item.documentId
      ? await (async () => {
          const documentId = item.documentId;
          if (!documentId) return null;
          const document = await d.documentRepository.findDocumentById(
            item.tenantId,
            documentId,
          );
          return document
            ? {
                documentId: document.id,
                documentTitle: document.title,
                page: item.page,
                quote: item.quote,
                url: document.url,
              }
            : null;
        })()
      : null,
  });
  const caseView = async (
    tenantId: string,
    id: string,
    visibleIds: string[] | null,
  ) => {
    const item = await d.judgmentCaseRepository.findJudgmentCaseById(
      tenantId,
      id,
      visibleIds,
    );
    return item && "status" in item ? shape(item) : null;
  };
  const findAsker = async (
    tenantId: string,
    askerId: string,
  ): Promise<User | null> =>
    (await d.userRepository.findUserById(tenantId, askerId)) ??
    (await d.userRepository.findUserById(null, askerId));
  const consultationView = async (
    item: import("../../../domain/entity/Consultation.js").Consultation,
    visibleOrganizationIds: string[] | null,
  ) => {
    const asker = await findAsker(item.tenantId, item.askerId);
    const judgmentCases = [];
    for (const id of item.caseIds) {
      const judgmentCase = await caseView(
        item.tenantId,
        id,
        visibleOrganizationIds,
      );
      if (judgmentCase) judgmentCases.push(judgmentCase);
    }
    return {
      id: item.id,
      situation: item.situation,
      createdAt: item.createdAt,
      askedBy: { id: asker?.id, name: asker?.name },
      judgmentCases,
      recordedJudgment: item.recordedJudgment,
    };
  };
  app.use("/api/*", async (c, next) => {
    if (
      ["POST", "PUT", "DELETE", "PATCH"].includes(c.req.method) &&
      c.req.header("origin") &&
      c.req.header("origin") !== new URL(c.req.url).origin
    )
      return json(c, { error: "Forbidden" }, 403);
    await next();
  });
  app.use("*", subscriptionGate(d));
  app.route("/", sessionRoutes(d));
  app.route("/", googleLoginRoutes(d));
  app.route("/", meRoutes(d));
  app.route("/", permissionsRoutes(d));
  app.route("/", tenantSettingsRoutes(d));
  app.route("/", usersRoutes(d));
  app.route("/", rolesRoutes(d));
  app.route("/", organizationsRoutes(d));
  app.route("/", csvImportRoutes(d));
  app.route("/", tenantsRoutes(d));
  app.route("/", productRoutes(d));
  app.route("/", signupRoutes(d));
  app.route("/", billingRoutes(d));
  app.route("/", lifecycleRoutes(d));
  app.route("/", accountSecurityRoutes(d));
  app.route("/", ssoRoutes(d));
  app.route("/", auditRoutes(d));
  app.route("/", usageRoutes(d));
  app.get("/api/judgment-cases", async (c) => {
    const check = await permitted(c, "viewJudgmentCases");
    if (check.response) return check.response;
    if (!check.current) return json(c, { error: "Unauthorized" }, 401);
    const current = check.current;
    const currentTenant = await tenant(c);
    if (!currentTenant) return json(c, { error: "Unauthorized" }, 401);
    const values = await permissions(current.user);
    const page = await d.judgmentCaseRepository.listJudgmentCases({
      tenantId: currentTenant.id,
      viewableOrganizationIds: values.includes("manageTenants")
        ? null
        : current.user.viewableOrganizationIds,
      organizationId: c.req.query("organization") ?? null,
      criterionId: c.req.query("criterion") ?? null,
      documentId: c.req.query("document") ?? null,
      query: c.req.query("q") ?? "",
      limit: Math.min(numberValue(c.req.query("limit"), 50), 200),
      offset: numberValue(c.req.query("offset"), 0),
    });
    return json(c, {
      items: await Promise.all(page.items.map(shape)),
      total: page.total,
    });
  });
  app.get("/api/judgment-cases/:id", async (c) => {
    const check = await permitted(c, "viewJudgmentCases");
    if (check.response) return check.response;
    if (!check.current) return json(c, { error: "Unauthorized" }, 401);
    const current = check.current;
    const currentTenant = await tenant(c);
    if (!currentTenant) return json(c, { error: "Unauthorized" }, 401);
    const values = await permissions(current.user);
    const item = await caseView(
      currentTenant.id,
      c.req.param("id"),
      values.includes("manageTenants")
        ? null
        : current.user.viewableOrganizationIds,
    );
    return item ? json(c, item) : json(c, { error: "Not found" }, 404);
  });
  app.get("/api/judgment-criteria", async (c) => {
    const check = await permitted(c, "viewJudgmentCriteria");
    if (check.response) return check.response;
    if (!check.current) return json(c, { error: "Unauthorized" }, 401);
    const current = check.current;
    const currentTenant = await tenant(c);
    if (!currentTenant) return json(c, { error: "Unauthorized" }, 401);
    const values = await permissions(current.user);
    return json(
      c,
      await d.judgmentCriterionRepository.listJudgmentCriteria({
        tenantId: currentTenant.id,
        viewableOrganizationIds: values.includes("manageTenants")
          ? null
          : current.user.viewableOrganizationIds,
        query: c.req.query("q") ?? "",
        limit: Math.min(numberValue(c.req.query("limit"), 50), 200),
        offset: numberValue(c.req.query("offset"), 0),
      }),
    );
  });
  app.post("/api/consultations", async (c) => {
    const check = await permitted(c, "consult");
    if (check.response) return check.response;
    if (!d.consultationMatching)
      return json(c, { error: "Service Unavailable" }, 503);
    if (!check.current) return json(c, { error: "Unauthorized" }, 401);
    const current = check.current;
    const currentTenant = await tenant(c);
    const input = await body(c);
    const situation = input.situation;
    if (
      typeof situation !== "string" ||
      situation.length < 1 ||
      situation.length > 2000
    )
      return json(c, { error: "Bad Request" }, 400);
    if (!currentTenant) return json(c, { error: "Unauthorized" }, 401);
    const values = await permissions(current.user);
    const page = await d.judgmentCaseRepository.listJudgmentCases({
      tenantId: currentTenant.id,
      viewableOrganizationIds: values.includes("manageTenants")
        ? null
        : current.user.viewableOrganizationIds,
      organizationId:
        typeof input.organizationId === "string" ? input.organizationId : null,
      criterionId: null,
      documentId: null,
      query: "",
      limit: 10000,
      offset: 0,
    });
    const matcher = d.consultationMatching;
    let ids: string[];
    try {
      ids = await tenantUsageRun(d, currentTenant.id, "consultation", () =>
        matcher.rankJudgmentCases({
          situation,
          candidates: page.items.map((item) => ({
            id: item.id,
            situation: item.situation,
            decision: item.decision,
            reason: item.reason,
          })),
          limit: 5,
        }),
      );
    } catch (error) {
      return responseError(c, error);
    }
    const item = {
      id: `consultation-${crypto.randomUUID()}`,
      tenantId: currentTenant.id,
      askerId: current.user.id,
      situation,
      caseIds: ids
        .filter((id) => page.items.some((candidate) => candidate.id === id))
        .slice(0, 5),
      recordedJudgment: null,
      createdAt: new Date().toISOString(),
    };
    await d.consultationRepository.saveConsultation(item);
    return json(
      c,
      await consultationView(
        item,
        values.includes("manageTenants")
          ? null
          : current.user.viewableOrganizationIds,
      ),
      201,
    );
  });
  app.get("/api/consultations", async (c) => {
    const check = await permitted(c, "consult");
    if (check.response) return check.response;
    if (!check.current) return json(c, { error: "Unauthorized" }, 401);
    const current = check.current;
    const currentTenant = await tenant(c);
    if (!currentTenant) return json(c, { error: "Unauthorized" }, 401);
    const values = await permissions(current.user);
    const page = await d.consultationRepository.listConsultations({
      tenantId: currentTenant.id,
      askerId: current.user.id,
      viewableOrganizationIds: values.includes("manageTenants")
        ? null
        : current.user.viewableOrganizationIds,
      organizationScope: c.req.query("scope") === "organization",
      status:
        c.req.query("status") === "recorded" ||
        c.req.query("status") === "unrecorded"
          ? (c.req.query("status") as "recorded" | "unrecorded")
          : null,
      query: c.req.query("q") ?? "",
      limit: 200,
      offset: 0,
    });
    return json(c, {
      items: await Promise.all(
        page.items.map(async (item) => {
          const asker = await findAsker(item.tenantId, item.askerId);
          return {
            id: item.id,
            situation: item.situation,
            createdAt: item.createdAt,
            askedBy: { id: asker?.id, name: asker?.name },
            recorded: Boolean(item.recordedJudgment),
          };
        }),
      ),
      total: page.total,
    });
  });
  app.get("/api/consultations/:id", async (c) => {
    const check = await permitted(c, "consult");
    if (check.response) return check.response;
    if (!check.current) return json(c, { error: "Unauthorized" }, 401);
    const current = check.current;
    const currentTenant = await tenant(c);
    if (!currentTenant) return json(c, { error: "Unauthorized" }, 401);
    const item = await d.consultationRepository.findConsultationById(
      currentTenant.id,
      c.req.param("id"),
    );
    if (!item) return json(c, { error: "Not found" }, 404);
    const asker = await findAsker(currentTenant.id, item.askerId);
    const values = await permissions(current.user);
    if (
      item.askerId !== current.user.id &&
      !values.includes("manageTenants") &&
      !asker?.organizationIds.some((id) =>
        current.user.viewableOrganizationIds.includes(id),
      )
    )
      return json(c, { error: "Not found" }, 404);
    return json(
      c,
      await consultationView(
        item,
        values.includes("manageTenants")
          ? null
          : current.user.viewableOrganizationIds,
      ),
    );
  });
  app.put("/api/consultations/:id/judgment", async (c) => {
    const check = await permitted(c, "recordJudgment");
    if (check.response) return check.response;
    if (!check.current) return json(c, { error: "Unauthorized" }, 401);
    const current = check.current;
    const currentTenant = await tenant(c);
    if (!currentTenant) return json(c, { error: "Unauthorized" }, 401);
    const item = await d.consultationRepository.findConsultationById(
      currentTenant.id,
      c.req.param("id"),
    );
    if (!item) return json(c, { error: "Not found" }, 404);
    const asker = await findAsker(currentTenant.id, item.askerId);
    const values = await permissions(current.user);
    if (
      item.askerId !== current.user.id &&
      !values.includes("manageTenants") &&
      !asker?.organizationIds.some((id) =>
        current.user.viewableOrganizationIds.includes(id),
      )
    )
      return json(c, { error: "Not found" }, 404);
    const input = await body(c);
    if (
      typeof input.decision !== "string" ||
      input.decision.trim() === "" ||
      typeof input.reason !== "string" ||
      input.reason.trim() === ""
    )
      return json(c, { error: "Bad Request" }, 400);
    const existing = item.recordedJudgment
      ? await d.judgmentCaseRepository.findJudgmentCaseById(
          currentTenant.id,
          item.recordedJudgment.judgmentCaseId,
          values.includes("manageTenants")
            ? null
            : current.user.viewableOrganizationIds,
        )
      : null;
    const judgment = {
      decision: input.decision,
      reason: input.reason,
    };
    if (existing && "status" in existing) {
      existing.decision = judgment.decision;
      existing.reason = judgment.reason;
      await d.judgmentCaseRepository.updateJudgmentCase(existing);
      item.recordedJudgment = { judgmentCaseId: existing.id, ...judgment };
    } else {
      const created: JudgmentCase = {
        id: `case-${crypto.randomUUID()}`,
        tenantId: currentTenant.id,
        situation: item.situation,
        ...judgment,
        quote: "",
        documentId: null,
        page: null,
        decidedOn: null,
        criteriaIds: [],
        deciders: current.user.organizationIds.map((organizationId) => ({
          id: `decider-${crypto.randomUUID()}`,
          name: current.user.name,
          organizationId,
        })),
        status: "extracted",
      };
      await d.judgmentCaseRepository.saveJudgmentCase(created);
      item.recordedJudgment = { judgmentCaseId: created.id, ...judgment };
    }
    await d.consultationRepository.updateConsultation(item);
    return json(
      c,
      await consultationView(
        item,
        values.includes("manageTenants")
          ? null
          : current.user.viewableOrganizationIds,
      ),
    );
  });
  app.get("/api/documents", async (c) => {
    const check = await permitted(c, "registerDocuments");
    if (check.response) return check.response;
    const currentTenant = await tenant(c);
    if (!currentTenant) return json(c, { error: "Unauthorized" }, 401);
    const page = await d.documentRepository.listDocuments({
      tenantId: currentTenant.id,
      status: c.req.query("status") ?? null,
      query: c.req.query("q") ?? "",
      limit: 200,
      offset: 0,
    });
    const items = await Promise.all(
      page.items.map(async (document) => {
        const cases =
          await d.judgmentCaseRepository.listJudgmentCasesByDocument(
            currentTenant.id,
            document.id,
          );
        return {
          id: document.id,
          title: document.title,
          kind: document.kind,
          pageCount: document.pageCount,
          url: document.url,
          status: document.status,
          judgmentCaseCount: cases.length,
          judgmentCriterionCount: cases.reduce(
            (total, item) => total + item.criteriaIds.length,
            0,
          ),
        };
      }),
    );
    return json(c, { items, total: page.total });
  });
  app.post("/api/documents", async (c) => {
    const check = await permitted(c, "registerDocuments");
    if (check.response) return check.response;
    const currentTenant = await tenant(c);
    if (!currentTenant) return json(c, { error: "Unauthorized" }, 401);
    const contentType = c.req.header("content-type") ?? "";
    let title = "";
    let url: string | null = null;
    let bytes: Uint8Array | null = null;
    if (contentType.includes("multipart")) {
      const form = await c.req.formData();
      title = String(form.get("title") ?? "");
      const file = form.get("file");
      if (
        !(file instanceof File) ||
        file.type !== "application/pdf" ||
        file.size > 32 * 1024 * 1024
      )
        return json(c, { error: "Bad Request" }, 400);
      bytes = new Uint8Array(await file.arrayBuffer());
    } else {
      const input = await body(c);
      title = typeof input.title === "string" ? input.title : "";
      url = typeof input.url === "string" ? input.url : null;
    }
    if (!title || (!url && !bytes))
      return json(c, { error: "Bad Request" }, 400);
    const document = {
      id: `document-${crypto.randomUUID()}`,
      tenantId: currentTenant.id,
      title,
      kind: bytes ? ("pdf" as const) : ("url" as const),
      url,
      pageCount: null,
      status: "registered" as const,
    };
    await d.documentRepository.saveDocument(document);
    if (bytes) await d.fileStorage.putFile(document.id, bytes);
    return json(
      c,
      {
        id: document.id,
        title: document.title,
        kind: document.kind,
        url: document.url,
        status: document.status,
        pageCount: document.pageCount,
        judgmentCaseCount: 0,
        judgmentCriterionCount: 0,
      },
      201,
    );
  });
  app.get("/api/documents/:id/file", async (c) => {
    const check = await permitted(c, "registerDocuments");
    if (check.response) return check.response;
    const currentTenant = await tenant(c);
    if (!currentTenant) return json(c, { error: "Unauthorized" }, 401);
    const document = await d.documentRepository.findDocumentById(
      currentTenant.id,
      c.req.param("id"),
    );
    const bytes = document ? await d.fileStorage.getFile(document.id) : null;
    return bytes
      ? new Response(bytes as unknown as BodyInit, {
          headers: { "content-type": "application/pdf" },
        })
      : json(c, { error: "Not found" }, 404);
  });
  app.post("/api/documents/:id/extractions", async (c) => {
    const check = await permitted(c, "registerDocuments");
    if (check.response) return check.response;
    const currentTenant = await tenant(c);
    if (!currentTenant) return json(c, { error: "Unauthorized" }, 401);
    const document = await d.documentRepository.findDocumentById(
      currentTenant.id,
      c.req.param("id"),
    );
    if (!document) return json(c, { error: "Not found" }, 404);
    if (!d.documentExtraction)
      return json(c, { error: "Service Unavailable" }, 503);
    const extractor = d.documentExtraction;
    try {
      const bytes = await d.fileStorage.getFile(document.id);
      const extracted = await tenantUsageRun(
        d,
        currentTenant.id,
        "documentExtraction",
        () =>
          extractor.extractJudgmentCases({
            title: document.title,
            source:
              document.kind === "pdf" && bytes
                ? { kind: "pdf", data: bytes }
                : { kind: "url", url: document.url ?? "" },
          }),
      );
      const existing =
        await d.judgmentCaseRepository.listJudgmentCasesByDocument(
          currentTenant.id,
          document.id,
        );
      for (const item of extracted) {
        if (
          existing.some(
            (judgmentCase) =>
              judgmentCase.page === item.page &&
              judgmentCase.quote === item.quote,
          )
        )
          continue;
        const organizations = [];
        for (const decider of item.deciders) {
          let organization =
            await d.organizationRepository.findOrganizationByName(
              currentTenant.id,
              decider.organization,
            );
          if (!organization) {
            organization = {
              id: `org-${crypto.randomUUID()}`,
              tenantId: currentTenant.id,
              name: decider.organization,
            };
            await d.organizationRepository.saveOrganization(organization);
          }
          organizations.push({
            id: `decider-${crypto.randomUUID()}`,
            name: decider.name,
            organizationId: organization.id,
          });
        }
        const criteriaIds = [];
        for (const name of item.criteria) {
          let criterion =
            await d.judgmentCriterionRepository.findJudgmentCriterionByName(
              currentTenant.id,
              name,
            );
          if (!criterion) {
            criterion = {
              id: `criterion-${crypto.randomUUID()}`,
              tenantId: currentTenant.id,
              name,
            };
            await d.judgmentCriterionRepository.saveJudgmentCriterion(
              criterion,
            );
          }
          criteriaIds.push(criterion.id);
        }
        const saved = {
          id: `case-${crypto.randomUUID()}`,
          tenantId: currentTenant.id,
          situation: item.situation,
          decision: item.decision,
          reason: item.reason,
          quote: item.quote,
          documentId: document.id,
          page: item.page,
          decidedOn: null,
          criteriaIds,
          deciders: organizations,
          status: "review" as const,
        };
        await d.judgmentCaseRepository.saveJudgmentCase(saved);
        existing.push(saved);
      }
      document.status = "review";
      await d.documentRepository.updateDocument(document);
      return json(c, { status: document.status });
    } catch (error) {
      if (error instanceof UsageLimitError) return responseError(c, error);
      document.status = "failed";
      await d.documentRepository.updateDocument(document);
      return json(c, { error: "Bad Gateway" }, 502);
    }
  });
  app.put("/api/documents/:id/status", async (c) => {
    const check = await permitted(c, "registerDocuments");
    if (check.response) return check.response;
    const currentTenant = await tenant(c);
    if (!currentTenant) return json(c, { error: "Unauthorized" }, 401);
    const document = await d.documentRepository.findDocumentById(
      currentTenant.id,
      c.req.param("id"),
    );
    if (!document) return json(c, { error: "Not found" }, 404);
    const input = await body(c);
    if (
      input.status !== "extracted" ||
      (document.status !== "review" && document.status !== "extracted")
    )
      return json(c, { error: "Conflict" }, 409);
    await documentUpdateStatus(
      d.documentRepository,
      d.judgmentCaseRepository,
      document,
      "extracted",
    );
    return json(c, { id: document.id, status: document.status });
  });
  app.get("/api/dashboard", async (c) => {
    const current = await auth(c);
    if (!current) return json(c, { error: "Unauthorized" }, 401);
    const currentTenant = await tenant(c);
    if (!currentTenant) return json(c, { error: "Unauthorized" }, 401);
    const values = await permissions(current.user);
    const visibleIds = values.includes("manageTenants")
      ? null
      : current.user.viewableOrganizationIds;
    const cases = await d.judgmentCaseRepository.listJudgmentCases({
      tenantId: currentTenant.id,
      viewableOrganizationIds: visibleIds,
      organizationId: null,
      criterionId: null,
      documentId: null,
      query: "",
      limit: 10000,
      offset: 0,
    });
    const criteria = await d.judgmentCriterionRepository.listJudgmentCriteria({
      tenantId: currentTenant.id,
      viewableOrganizationIds: visibleIds,
      query: "",
      limit: 10000,
      offset: 0,
    });
    const documents = await d.documentRepository.listDocuments({
      tenantId: currentTenant.id,
      status: null,
      query: "",
      limit: 10000,
      offset: 0,
    });
    const consultations = await d.consultationRepository.listConsultations({
      tenantId: currentTenant.id,
      askerId: current.user.id,
      viewableOrganizationIds: visibleIds,
      organizationScope: true,
      status: "unrecorded",
      query: "",
      limit: 10000,
      offset: 0,
    });
    const organizationIds = [
      ...new Set(
        cases.items.flatMap((item) =>
          item.deciders.map((decider) => decider.organizationId),
        ),
      ),
    ];
    const organizationCaseCounts = await Promise.all(
      organizationIds.map(async (organizationId) => ({
        organizationId,
        name: await organizationName(currentTenant.id, organizationId),
        judgmentCaseCount:
          await d.organizationRepository.countOrganizationJudgmentCases(
            organizationId,
          ),
      })),
    );
    return json(c, {
      unrecordedConsultationCount: consultations.total,
      documentsAwaitingReviewCount: documents.items.filter(
        (item) => item.status === "review",
      ).length,
      judgmentCaseCount: cases.total,
      judgmentCriterionCount: criteria.total,
      extractedDocumentCount: values.includes("registerDocuments")
        ? documents.items.filter((item) => item.status === "extracted").length
        : null,
      organizationCaseCounts,
    });
  });
  return app;
};
