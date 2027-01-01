import type { Context } from "hono";
import { Hono } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { EXTRACTION_STALE_AFTER_MS } from "../../../domain/entity/Document.js";
import type { JudgmentCase } from "../../../domain/entity/JudgmentCase.js";
import type { PermissionCode } from "../../../domain/entity/Permission.js";
import type { User } from "../../../domain/entity/User.js";
import { judgmentDecidedOnFromInstant } from "../../../domain/judgmentCase/judgmentDecidedOnFromInstant.js";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import type { FeatureFlagRepository } from "../../../domain/usecase/adapter-interface/repository/FeatureFlagRepository.js";
import { validateAttachmentSet } from "../../../domain/usecase/attachmentValidate.js";
import { documentExtractionStart } from "../../../domain/usecase/documentExtractionStart.js";
import { documentUpdateStatus } from "../../../domain/usecase/documentUpdateStatus.js";
import {
  type AuthenticatedUser,
  authenticate,
} from "../../../domain/usecase/sessionAuth.js";
import { sessionGet } from "../../../domain/usecase/sessionGet.js";
import { tenantUsageRun } from "../../../domain/usecase/usage/tenantUsageRun.js";
import { UsageLimitError } from "../../../domain/usecase/usage/UsageLimitError.js";
import { AiDailyLimitExceededError } from "../../external/AiDailyLimitExceededError.js";
import { errorName } from "../../external/WorkersAiDocumentExtractionAdapter.js";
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
  const authenticatedByContext = new WeakMap<
    Context,
    Promise<AuthenticatedUser | null>
  >();
  const auth = async (c: Context) => {
    let current = authenticatedByContext.get(c);
    if (!current) {
      current = authenticate(d, token(c)).catch(() => null);
      authenticatedByContext.set(c, current);
    }
    return current;
  };
  const tenant = async (c: Context) => {
    const current = await auth(c);
    return current?.session.tenantId
      ? d.tenantRepository.findTenantById(current.session.tenantId)
      : null;
  };
  const permitted = async (c: Context, permission: PermissionCode) => {
    const current = await auth(c);
    if (!current)
      return {
        response: json(c, { error: "Unauthorized" }, 401),
        current: null,
      };
    if (
      !current.permissions.includes(permission) &&
      !current.permissions.includes("manageTenants")
    )
      return { response: json(c, { error: "Forbidden" }, 403), current };
    return { response: null, current };
  };
  const organizationName = async (tenantId: string, id: string) =>
    (await d.organizationRepository.findOrganizationById(tenantId, id))?.name ??
    "";
  const criterionNames = new Map<string, Promise<string>>();
  const criteriaFor = (item: JudgmentCase) =>
    Promise.all(
      item.criteriaIds.map((id) => {
        const key = `${item.tenantId}:${id}`;
        let name = criterionNames.get(key);
        if (!name) {
          name = d.judgmentCriterionRepository
            .findJudgmentCriterionById(item.tenantId, id)
            .then((criterion) => {
              if (!criterion)
                throw new Error(
                  `Judgment case ${item.id} references missing criterion ${id}`,
                );
              return criterion.name;
            });
          criterionNames.set(key, name);
        }
        return name;
      }),
    );
  type JudgmentCaseShapeContext = {
    organizationNames: Map<string, string>;
    criterionNames: Map<string, string>;
    documents: Map<
      string,
      import("../../../domain/entity/Document.js").Document
    >;
    attachments: Map<
      string,
      import("../../../domain/entity/ConsultationAttachment.js").ConsultationAttachment[]
    >;
  };
  const shape = async (
    item: JudgmentCase,
    context?: JudgmentCaseShapeContext,
  ) => ({
    id: item.id,
    situation: item.situation,
    decision: item.decision,
    reason: item.reason,
    decidedOn: item.decidedOn,
    deciders: await Promise.all(
      item.deciders.map(async (decider) => ({
        name: decider.name,
        organizationName:
          context?.organizationNames.get(decider.organizationId) ??
          (await organizationName(item.tenantId, decider.organizationId)),
      })),
    ),
    criteria: await (context
      ? Promise.all(
          item.criteriaIds.map((id) => {
            const name = context.criterionNames.get(id);
            if (!name)
              throw new Error(
                `Judgment case ${item.id} references missing criterion ${id}`,
              );
            return name;
          }),
        )
      : criteriaFor(item)
    ).then((names) =>
      item.documentId === null
        ? names
        : item.criteriaIds.map((id, index) => ({ id, name: names[index] })),
    ),
    citation: item.documentId
      ? await (async () => {
          const documentId = item.documentId;
          if (!documentId) return null;
          const document = context
            ? (context.documents.get(documentId) ?? null)
            : await d.documentRepository.findDocumentById(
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
    ...(await (context
      ? Promise.resolve(context.attachments.get(item.id) ?? [])
      : d.consultationAttachmentRepository.listByJudgmentCase(
          item.tenantId,
          item.id,
        )
    ).then((items) =>
      items.length
        ? {
            attachments: items.map((attachment) => ({
              id: attachment.id,
              kind: attachment.kind,
              fileName: attachment.fileName,
              mediaType: attachment.mediaType,
              byteSize: attachment.byteSize,
              url: `/api/attachments/${attachment.id}`,
            })),
          }
        : {},
    )),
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
    for (const match of item.matches) {
      const judgmentCase = await caseView(
        item.tenantId,
        match.judgmentCaseId,
        visibleOrganizationIds,
      );
      if (judgmentCase)
        judgmentCases.push({ ...judgmentCase, similarity: match.similarity });
    }
    return {
      id: item.id,
      situation: item.situation,
      createdAt: item.createdAt,
      askedBy: { id: asker?.id, name: asker?.name },
      judgmentCases,
      recordedJudgment:
        item.recordedJudgment &&
        (visibleOrganizationIds === null ||
          visibleOrganizationIds.includes(item.recordedJudgment.organizationId))
          ? item.recordedJudgment
          : null,
      ...(await d.consultationAttachmentRepository
        .listByConsultation(item.tenantId, item.id)
        .then((items) =>
          items.length
            ? {
                attachments: items.map((attachment) => ({
                  id: attachment.id,
                  kind: attachment.kind,
                  fileName: attachment.fileName,
                  mediaType: attachment.mediaType,
                  byteSize: attachment.byteSize,
                  url: `/api/attachments/${attachment.id}`,
                })),
              }
            : {},
        )),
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
  const flags = (
    d as AppDependencies & { featureFlagRepository?: FeatureFlagRepository }
  ).featureFlagRepository;
  const documentExtractionEnabled = async () =>
    (await flags?.isEnabled("document_extraction")) ?? false;
  app.get("/api/session", async (c) => {
    try {
      const session = await sessionGet(d, token(c));
      return c.json({
        ...session,
        features: { documentExtraction: await documentExtractionEnabled() },
      });
    } catch (error) {
      return responseError(c, error);
    }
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
    const values = current.permissions;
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
    const [organizations, criteria, documents, attachments] = await Promise.all(
      [
        d.organizationRepository.listOrganizations({
          tenantId: currentTenant.id,
          viewableOrganizationIds: values.includes("manageTenants")
            ? null
            : current.user.viewableOrganizationIds,
          query: "",
          limit: 10000,
          offset: 0,
        }),
        d.judgmentCriterionRepository.listJudgmentCriteria({
          tenantId: currentTenant.id,
          viewableOrganizationIds: values.includes("manageTenants")
            ? null
            : current.user.viewableOrganizationIds,
          query: "",
          limit: 10000,
          offset: 0,
        }),
        d.documentRepository.listDocuments({
          tenantId: currentTenant.id,
          status: null,
          query: "",
          limit: 10000,
          offset: 0,
        }),
        d.consultationAttachmentRepository.listByJudgmentCases(
          currentTenant.id,
          page.items.map((item) => item.id),
        ),
      ],
    );
    const context: JudgmentCaseShapeContext = {
      organizationNames: new Map(
        organizations.items.map((organization) => [
          organization.id,
          organization.name,
        ]),
      ),
      criterionNames: new Map(
        criteria.items.map((criterion) => [criterion.id, criterion.name]),
      ),
      documents: new Map(
        documents.items.map((document) => [document.id, document]),
      ),
      attachments: new Map(
        page.items.map((item) => [
          item.id,
          attachments.filter(
            (attachment) => attachment.judgmentCaseId === item.id,
          ),
        ]),
      ),
    };
    return json(c, {
      items: await Promise.all(page.items.map((item) => shape(item, context))),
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
    const values = current.permissions;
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
    const values = current.permissions;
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
    const multipart = (c.req.header("content-type") ?? "").includes(
      "multipart/form-data",
    );
    let input: JsonBody = {};
    const uploads: {
      fileName: string;
      mediaType: string;
      bytes: Uint8Array;
    }[] = [];
    if (multipart) {
      const form = await c.req.formData();
      input.situation = form.get("situation");
      input.organizationId = form.get("organizationId");
      const files = form
        .getAll("attachment")
        .filter((value): value is File => value instanceof File);
      if (files.length > 5)
        return json(c, { error: "添付ファイルの件数が5件を超えています" }, 400);
      if (
        files.reduce((total, file) => total + file.size, 0) >
        20 * 1024 * 1024
      )
        return json(
          c,
          { error: "添付ファイルの合計サイズが20 MiBを超えています" },
          400,
        );
      for (const file of files) {
        const mediaType = file.type.toLowerCase();
        if (
          (mediaType.startsWith("image/") && file.size > 5 * 1024 * 1024) ||
          ((file.name.toLowerCase().endsWith(".csv") ||
            mediaType === "text/csv") &&
            file.size > 1024 * 1024)
        )
          return json(
            c,
            {
              error: mediaType.startsWith("image/")
                ? "画像のサイズが5 MiBを超えています"
                : "CSVのサイズが1 MiBを超えています",
            },
            400,
          );
        uploads.push({
          fileName: file.name,
          mediaType: file.type,
          bytes: new Uint8Array(await file.arrayBuffer()),
        });
      }
    } else input = await body(c);
    const situation = input.situation;
    if (
      typeof situation !== "string" ||
      situation.length < 1 ||
      situation.length > 2000
    )
      return json(c, { error: "Bad Request" }, 400);
    if (!currentTenant) return json(c, { error: "Unauthorized" }, 401);
    const validation = validateAttachmentSet(uploads);
    if (!validation.ok) return json(c, { error: validation.reason }, 400);
    const values = current.permissions;
    const page = await d.judgmentCaseRepository.listJudgmentCases({
      tenantId: currentTenant.id,
      viewableOrganizationIds: values.includes("manageTenants")
        ? null
        : current.user.viewableOrganizationIds,
      organizationId:
        typeof input.organizationId === "string" && input.organizationId
          ? input.organizationId
          : null,
      criterionId: null,
      documentId: null,
      query: "",
      limit: 10000,
      offset: 0,
    });
    const matcher = d.consultationMatching;
    let matches: Awaited<ReturnType<typeof matcher.rankJudgmentCases>>;
    try {
      matches = await tenantUsageRun(
        d,
        currentTenant.id,
        "consultation",
        async () =>
          matcher.rankJudgmentCases({
            situation,
            candidates: await Promise.all(
              page.items.map(async (item) => ({
                id: item.id,
                situation: item.situation,
                decision: item.decision,
                reason: item.reason,
                criteria: await criteriaFor(item),
                quote: item.quote,
              })),
            ),
            limit: 5,
            attachments: uploads.map((file, index) =>
              validation.results[index].kind === "image"
                ? {
                    kind: "image" as const,
                    mediaType: validation.results[index].mediaType,
                    data: file.bytes,
                  }
                : {
                    kind: "csv" as const,
                    fileName: file.fileName,
                    text: new TextDecoder().decode(file.bytes),
                  },
            ),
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
      matches: matches
        .filter((match) =>
          page.items.some((candidate) => candidate.id === match.id),
        )
        .slice(0, 5)
        .map((match) => ({
          judgmentCaseId: match.id,
          similarity: match.similarity,
        })),
      recordedJudgment: null,
      createdAt: new Date().toISOString(),
    };
    await d.consultationRepository.saveConsultation(item);
    for (const [index, file] of uploads.entries()) {
      const result = validation.results[index];
      if (!result?.ok)
        throw new Error("Attachment validation result is missing");
      const attachmentId = crypto.randomUUID();
      const storageKey = `attachments/${currentTenant.id}/${attachmentId}`;
      await d.fileStorage.putFile(storageKey, file.bytes);
      try {
        await d.consultationAttachmentRepository.save({
          id: attachmentId,
          tenantId: currentTenant.id,
          consultationId: item.id,
          judgmentCaseId: null,
          kind: result.kind,
          fileName: file.fileName,
          mediaType: result.mediaType,
          byteSize: file.bytes.byteLength,
          storageKey,
          createdAt: new Date().toISOString(),
        });
      } catch (error) {
        try {
          await d.fileStorage.deleteFile(storageKey);
        } catch (cleanupError) {
          console.error("Attachment cleanup failed:", errorName(cleanupError));
        }
        throw error;
      }
    }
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
    const values = current.permissions;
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
    const values = current.permissions;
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
    const values = current.permissions;
    if (
      item.askerId !== current.user.id &&
      !values.includes("manageTenants") &&
      !asker?.organizationIds.some((id) =>
        current.user.viewableOrganizationIds.includes(id),
      )
    )
      return json(c, { error: "Not found" }, 404);
    const input = await body(c);
    if (current.user.organizationIds.length === 0)
      return json(c, { error: "Forbidden" }, 403);
    if (
      typeof input.decision !== "string" ||
      input.decision.trim() === "" ||
      typeof input.reason !== "string" ||
      input.reason.trim() === ""
    )
      return json(c, { error: "Bad Request" }, 400);
    if (typeof input.organizationId !== "string")
      return json(c, { error: "Bad Request" }, 400);
    if (
      !current.user.organizationIds.includes(input.organizationId) ||
      !current.user.viewableOrganizationIds.includes(input.organizationId)
    )
      return json(c, { error: "Forbidden" }, 403);
    const existing = item.recordedJudgment
      ? await d.judgmentCaseRepository.findJudgmentCaseById(
          currentTenant.id,
          item.recordedJudgment.judgmentCaseId,
          null,
        )
      : null;
    if (
      existing &&
      "status" in existing &&
      existing.deciders.some(
        (decider) =>
          !current.user.viewableOrganizationIds.includes(
            decider.organizationId,
          ),
      )
    )
      return json(c, { error: "Forbidden" }, 403);
    const criterionIds = input.criterionIds;
    const newCriterionNames = input.newCriterionNames;
    if (
      !Array.isArray(criterionIds) ||
      !criterionIds.every((value) => typeof value === "string") ||
      !Array.isArray(newCriterionNames) ||
      !newCriterionNames.every((value) => typeof value === "string")
    )
      return json(c, { error: "Bad Request" }, 400);
    const trimmedCriterionNames = newCriterionNames.map((value) =>
      value.trim(),
    );
    if (
      trimmedCriterionNames.some(
        (value) => value.length < 1 || value.length > 50,
      ) ||
      (criterionIds.length === 0 && trimmedCriterionNames.length === 0)
    )
      return json(c, { error: "Bad Request" }, 400);
    const visibleCriteria =
      await d.judgmentCriterionRepository.listJudgmentCriteria({
        tenantId: currentTenant.id,
        viewableOrganizationIds: values.includes("manageTenants")
          ? null
          : current.user.viewableOrganizationIds,
        query: "",
        limit: 10000,
        offset: 0,
      });
    if (
      !criterionIds.every((id) =>
        visibleCriteria.items.some((criterion) => criterion.id === id),
      )
    )
      return json(c, { error: "Forbidden" }, 403);
    const resolvedCriterionIds = [...criterionIds];
    for (const name of new Set(trimmedCriterionNames)) {
      const criterion =
        await d.judgmentCriterionRepository.findJudgmentCriterionByName(
          currentTenant.id,
          name,
        );
      if (criterion) {
        if (!visibleCriteria.items.some((item) => item.id === criterion.id))
          return json(c, { error: "Conflict" }, 409);
        if (!resolvedCriterionIds.includes(criterion.id))
          resolvedCriterionIds.push(criterion.id);
      } else {
        const createdCriterion = {
          id: `criterion-${crypto.randomUUID()}`,
          tenantId: currentTenant.id,
          name,
        };
        await d.judgmentCriterionRepository.saveJudgmentCriterion(
          createdCriterion,
        );
        resolvedCriterionIds.push(createdCriterion.id);
      }
    }
    const judgment = {
      decision: input.decision,
      reason: input.reason,
      organizationId: input.organizationId,
      decidedOn: judgmentDecidedOnFromInstant(new Date()),
      criteria: trimmedCriterionNames,
    };
    if (existing && "status" in existing) {
      existing.decision = judgment.decision;
      existing.reason = judgment.reason;
      existing.decidedOn = judgment.decidedOn;
      existing.criteriaIds = resolvedCriterionIds;
      existing.deciders = [
        {
          id: `decider-${crypto.randomUUID()}`,
          name: current.user.name,
          organizationId: judgment.organizationId,
        },
      ];
      await d.judgmentCaseRepository.updateJudgmentCase(existing);
      item.recordedJudgment = {
        judgmentCaseId: existing.id,
        ...judgment,
        criteria: await criteriaFor(existing),
        deciders: await Promise.all(
          existing.deciders.map(async (decider) => ({
            id: decider.id,
            name: decider.name,
            organizationName: await organizationName(
              currentTenant.id,
              decider.organizationId,
            ),
          })),
        ),
      };
    } else {
      const created: JudgmentCase = {
        id: `case-${crypto.randomUUID()}`,
        tenantId: currentTenant.id,
        situation: item.situation,
        ...judgment,
        quote: "",
        documentId: null,
        page: null,
        decidedOn: judgment.decidedOn,
        criteriaIds: resolvedCriterionIds,
        deciders: [
          {
            id: `decider-${crypto.randomUUID()}`,
            name: current.user.name,
            organizationId: judgment.organizationId,
          },
        ],
        status: "extracted",
      };
      await d.judgmentCaseRepository.saveJudgmentCase(created);
      item.recordedJudgment = {
        judgmentCaseId: created.id,
        ...judgment,
        criteria: await criteriaFor(created),
        deciders: await Promise.all(
          created.deciders.map(async (decider) => ({
            id: decider.id,
            name: decider.name,
            organizationName: await organizationName(
              currentTenant.id,
              decider.organizationId,
            ),
          })),
        ),
      };
    }
    await d.consultationAttachmentRepository.setJudgmentCase(
      currentTenant.id,
      item.id,
      item.recordedJudgment.judgmentCaseId,
    );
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
  app.get("/api/attachments/:attachmentId", async (c) => {
    const current = await auth(c);
    if (!current) return json(c, { error: "Unauthorized" }, 401);
    const currentTenant = await tenant(c);
    if (!currentTenant) return json(c, { error: "Unauthorized" }, 401);
    const attachment = await d.consultationAttachmentRepository.findById(
      currentTenant.id,
      c.req.param("attachmentId"),
    );
    if (!attachment) return json(c, { error: "Not found" }, 404);
    const consultation = await d.consultationRepository.findConsultationById(
      currentTenant.id,
      attachment.consultationId,
    );
    const asker = consultation
      ? await findAsker(currentTenant.id, consultation.askerId)
      : null;
    const values = current.permissions;
    const organizationAccess =
      consultation &&
      asker &&
      (consultation.askerId === current.user.id ||
        values.includes("manageTenants") ||
        (values.includes("consult") &&
          asker.organizationIds.some((id) =>
            current.user.viewableOrganizationIds.includes(id),
          )));
    const caseAccess =
      attachment.judgmentCaseId &&
      values.includes("viewJudgmentCases") &&
      (await d.judgmentCaseRepository.findJudgmentCaseById(
        currentTenant.id,
        attachment.judgmentCaseId,
        values.includes("manageTenants")
          ? null
          : current.user.viewableOrganizationIds,
      ));
    if (!organizationAccess && !caseAccess)
      return json(c, { error: "Not found" }, 404);
    const bytes = await d.fileStorage.getFile(attachment.storageKey);
    if (!bytes) return json(c, { error: "Not found" }, 404);
    return new Response(bytes as unknown as BodyInit, {
      headers: {
        "content-type": attachment.mediaType,
        "cache-control": "private, no-store",
      },
    });
  });
  app.delete("/api/attachments/:attachmentId", async (c) => {
    const current = await auth(c);
    if (!current) return json(c, { error: "Unauthorized" }, 401);
    const currentTenant = await tenant(c);
    if (!currentTenant) return json(c, { error: "Unauthorized" }, 401);
    const attachment = await d.consultationAttachmentRepository.findById(
      currentTenant.id,
      c.req.param("attachmentId"),
    );
    if (!attachment) return json(c, { error: "Not found" }, 404);
    const consultation = await d.consultationRepository.findConsultationById(
      currentTenant.id,
      attachment.consultationId,
    );
    const asker = consultation
      ? await findAsker(currentTenant.id, consultation.askerId)
      : null;
    const values = current.permissions;
    const visible =
      consultation &&
      asker &&
      (consultation.askerId === current.user.id ||
        values.includes("manageTenants") ||
        (values.includes("consult") &&
          asker.organizationIds.some((id) =>
            current.user.viewableOrganizationIds.includes(id),
          )));
    if (!visible) return json(c, { error: "Not found" }, 404);
    if (consultation.askerId !== current.user.id)
      return json(c, { error: "Forbidden" }, 403);
    await d.fileStorage.deleteFile(attachment.storageKey);
    await d.consultationAttachmentRepository.delete(
      currentTenant.id,
      attachment.id,
    );
    return new Response(null, { status: 204 });
  });
  app.get("/api/documents", async (c) => {
    const check = await permitted(c, "registerDocuments");
    if (check.response) return check.response;
    const currentTenant = await tenant(c);
    if (!currentTenant) return json(c, { error: "Unauthorized" }, 401);
    const page = await d.documentRepository.listDocuments({
      tenantId: currentTenant.id,
      status: c.req.query("status") || null,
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
          extractionStale:
            document.status === "extracting" &&
            document.extractionStartedAt != null &&
            document.extractionStartedAt.getTime() <
              Date.now() - EXTRACTION_STALE_AFTER_MS,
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
      registeredByUserId: check.current?.user.id ?? null,
      registeredBySuperadmin:
        check.current?.permissions.includes("manageTenants") ?? false,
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
  app.get("/api/documents/:id/judgment-cases", async (c) => {
    if (!(await documentExtractionEnabled()))
      return json(c, { error: "Not found" }, 404);
    const check = await permitted(c, "registerDocuments");
    if (check.response) return check.response;
    if (!check.current) return json(c, { error: "Unauthorized" }, 401);
    const currentTenant = await tenant(c);
    if (!currentTenant) return json(c, { error: "Unauthorized" }, 401);
    const items = await d.judgmentCaseRepository.listJudgmentCasesByDocument(
      currentTenant.id,
      c.req.param("id"),
    );
    const visible = check.current.permissions.includes("manageTenants")
      ? null
      : check.current.user.viewableOrganizationIds;
    return json(c, {
      items: await Promise.all(
        items
          .filter(
            (item) =>
              visible === null ||
              item.deciders.some((decider) =>
                visible.includes(decider.organizationId),
              ),
          )
          .map(async (item) => {
            const shaped = await shape(item);
            return {
              ...shaped,
              deciders: shaped.deciders.filter(
                (decider) =>
                  (decider.name && decider.name.trim() !== "") ||
                  (decider.organizationName &&
                    decider.organizationName.trim() !== ""),
              ),
            };
          }),
      ),
    });
  });
  app.post("/api/documents/:id/extractions", async (c) => {
    if (!(await documentExtractionEnabled()))
      return json(c, { error: "Not found" }, 404);
    const check = await permitted(c, "registerDocuments");
    if (check.response) return check.response;
    const currentTenant = await tenant(c);
    if (!currentTenant) return json(c, { error: "Unauthorized" }, 401);
    let result: Awaited<ReturnType<typeof documentExtractionStart>>;
    try {
      result = await tenantUsageRun(
        d,
        currentTenant.id,
        "documentExtraction",
        () =>
          documentExtractionStart(d, {
            tenantId: currentTenant.id,
            documentId: c.req.param("id"),
            requester: check.current,
            isDailyLimitExceeded: (error) =>
              error instanceof AiDailyLimitExceededError,
            reportFailure: (error) =>
              console.error("Document extraction failed:", errorName(error)),
          }),
        (value) => value.kind === "extracted",
      );
    } catch (error) {
      if (error instanceof UsageLimitError) return responseError(c, error);
      throw error;
    }
    switch (result.kind) {
      case "notFound":
        return json(c, { error: "Not found" }, 404);
      case "registrantOrganizationRequired":
        return json(c, { error: "Registrant organization is required" }, 409);
      case "unavailable":
        return json(c, { error: "Service Unavailable" }, 503);
      case "conflict":
        return json(c, { error: "Conflict" }, 409);
      case "extracted":
        return json(c, { status: result.status });
      case "failed":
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
    const values = current.permissions;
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
      extractedDocumentCount:
        values.includes("registerDocuments") || values.includes("manageTenants")
          ? documents.items.filter((item) => item.status === "extracted").length
          : null,
      organizationCaseCounts,
    });
  });
  return app;
};
