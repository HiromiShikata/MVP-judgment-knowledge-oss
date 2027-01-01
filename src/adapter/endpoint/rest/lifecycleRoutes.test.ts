import { describe, expect, it } from "vitest";
import type { Consultation } from "../../../domain/entity/Consultation.js";
import type { ConsultationAttachment } from "../../../domain/entity/ConsultationAttachment.js";
import type { Document } from "../../../domain/entity/Document.js";
import type { JudgmentCase } from "../../../domain/entity/JudgmentCase.js";
import type { Organization } from "../../../domain/entity/Organization.js";
import type { Role } from "../../../domain/entity/Role.js";
import type { SubscriptionPlan } from "../../../domain/entity/SubscriptionPlan.js";
import type { TenantSubscription } from "../../../domain/entity/TenantSubscription.js";
import type { User } from "../../../domain/entity/User.js";
import type {
  Clock,
  PaidSaasConfig,
} from "../../../domain/usecase/adapter-interface/paidSaasPorts.js";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import type { TenantDataPort } from "../../../domain/usecase/adapter-interface/repository/TenantDataRepository.js";
import { bootstrapTenant } from "../../../domain/usecase/bootstrapTenant.js";
import { runTenantLifecycle } from "../../../domain/usecase/lifecycle/runTenantLifecycle.js";
import { createInMemoryDependencies } from "../../repository/createInMemoryDependencies.js";
import { InMemorySecretCipher } from "../../repository/InMemorySecretCipher.js";
import { createApp } from "./createApp.js";
import {
  call,
  createUserWithPermissions,
  loginAs,
} from "./testSupport/apiFixture.js";

const OWNER_PASSWORD = "owner-password-123";
const DAY_MS = 24 * 60 * 60 * 1000;
const ENDED_AT = new Date("2026-01-10T00:00:00.000Z");
const DELETION_DATE = new Date(ENDED_AT.getTime() + 90 * DAY_MS);
const ONE_SECOND_MS = 1000;
const LATER = new Date("2030-06-01T00:00:00.000Z");

const plan: SubscriptionPlan = {
  code: "standard",
  name: "標準",
  description: "標準プラン",
  priceTaxIncludedYen: 11000,
  priceTaxExcludedYen: 10000,
  stripePriceId: "price_test_standard",
  userLimit: 5,
  consultationLimitPerPeriod: 100,
  documentExtractionLimitPerPeriod: 20,
};

const paidSaasConfig = (
  tenantDataDeletionEnabled: boolean,
): PaidSaasConfig => ({
  enabled: true,
  plans: [plan],
  appBaseUrl: "https://app.example",
  errorNotificationTo: "ops@example.test",
  contactEmail: "contact@example.test",
  tenantDataDeletionEnabled,
  legalVersions: {
    termsOfService: "2026-01",
    privacyPolicy: "2026-01",
    commercialTransactions: "2026-01",
  },
});

class TestClock implements Clock {
  private current: Date;

  constructor(initial: Date) {
    this.current = new Date(initial.getTime());
  }

  now(): Date {
    return new Date(this.current.getTime());
  }

  set(date: Date): void {
    this.current = new Date(date.getTime());
  }
}

const documentBytes = (tenantId: string): Uint8Array =>
  new TextEncoder().encode(`original pdf bytes of ${tenantId}\u0000\u00ff`);

const attachmentBytes = (tenantId: string): Uint8Array =>
  new TextEncoder().encode(`"original csv of ${tenantId}",\u00ff\n1,2\n`);

const tenantRows = (tenantId: string) => {
  const organization: Organization = {
    id: `org-${tenantId}`,
    tenantId,
    name: `組織-${tenantId}`,
  };
  const role: Role = {
    id: `role-custom-${tenantId}`,
    name: `役割-${tenantId}`,
    kind: "custom",
    permissions: ["viewJudgmentCases"],
    tenantId,
  };
  const member: User = {
    id: `user-member-${tenantId}`,
    email: `member-${tenantId}@example.test`,
    name: `メンバー-${tenantId}`,
    passwordHash: `hash-of-${tenantId}-password`,
    status: "active",
    tenantId,
    roleIds: [role.id],
    organizationIds: [organization.id],
    viewableOrganizationIds: [organization.id],
  };
  const document: Document = {
    id: `doc-${tenantId}`,
    tenantId,
    title: `資料-${tenantId}`,
    kind: "pdf",
    url: null,
    pageCount: 3,
    status: "extracted",
  };
  const judgmentCase: JudgmentCase = {
    id: `case-${tenantId}`,
    tenantId,
    situation: `状況-${tenantId}`,
    decision: "判断",
    reason: "理由",
    quote: "引用",
    documentId: document.id,
    page: 1,
    criteriaIds: [],
    deciders: [
      {
        id: `decider-${tenantId}`,
        name: "担当",
        organizationId: organization.id,
      },
    ],
    status: "extracted",
  };
  const consultation: Consultation = {
    id: `consultation-${tenantId}`,
    tenantId,
    askerId: member.id,
    situation: `相談-${tenantId}`,
    matches: [{ judgmentCaseId: judgmentCase.id, similarity: null }],
    recordedJudgment: null,
    createdAt: "2026-01-05T00:00:00.000Z",
  };
  const attachment: ConsultationAttachment = {
    id: `attachment-${tenantId}`,
    tenantId,
    consultationId: consultation.id,
    judgmentCaseId: null,
    kind: "csv",
    fileName: `添付-${tenantId}.csv`,
    mediaType: "text/csv",
    byteSize: attachmentBytes(tenantId).length,
    storageKey: `attachments/${tenantId}/attachment-${tenantId}`,
    createdAt: "2026-01-05T00:00:00.000Z",
  };
  return {
    organization,
    role,
    member,
    document,
    judgmentCase,
    consultation,
    attachment,
  };
};

const subscription = (
  tenantId: string,
  overrides: Partial<TenantSubscription>,
): TenantSubscription => ({
  tenantId,
  planCode: plan.code,
  status: "ended",
  stripeCustomerId: `cus_${tenantId}`,
  stripeSubscriptionId: `sub_${tenantId}`,
  currentPeriodStart: new Date("2025-12-10T00:00:00.000Z"),
  currentPeriodEnd: ENDED_AT,
  cancelAtPeriodEnd: false,
  startedAt: new Date("2025-11-10T00:00:00.000Z"),
  endedAt: ENDED_AT,
  dataDeletedAt: null,
  ...overrides,
});

const secretCipher = new InMemorySecretCipher();

const createFixture = async (options: {
  tenantDataDeletionEnabled: boolean;
  clock: TestClock;
  tenantData?: TenantDataPort;
  subscriptions?: TenantSubscription[];
}) => {
  const a = tenantRows("tenant-a");
  const b = tenantRows("tenant-b");
  const dependencies: AppDependencies = createInMemoryDependencies({
    secretCipher,
    clock: options.clock,
    paidSaas: paidSaasConfig(options.tenantDataDeletionEnabled),
    organizations: [a.organization, b.organization],
    roles: [a.role, b.role],
    users: [a.member, b.member],
    documents: [a.document, b.document],
    cases: [a.judgmentCase, b.judgmentCase],
    consultations: [a.consultation, b.consultation],
    attachments: [a.attachment, b.attachment],
    files: new Map([
      [a.document.id, documentBytes("tenant-a")],
      [b.document.id, documentBytes("tenant-b")],
      [a.attachment.storageKey, attachmentBytes("tenant-a")],
      [b.attachment.storageKey, attachmentBytes("tenant-b")],
    ]),
    ...(options.tenantData ? { tenantData: options.tenantData } : {}),
  });
  for (const tenantId of ["tenant-a", "tenant-b"]) {
    await bootstrapTenant(dependencies, {
      tenantId,
      tenantName: `テナント-${tenantId}`,
      loginMethods: ["password"],
      superAdmin: {
        email: "super@example.test",
        name: "管理者",
        password: "super-password-123",
      },
      ownerUser: {
        email: `owner-${tenantId}@example.test`,
        name: `Owner-${tenantId}`,
        password: OWNER_PASSWORD,
      },
      seedJudgmentCases: [],
    });
  }
  for (const item of options.subscriptions ?? []) {
    await dependencies.tenantSubscriptionRepository.saveTenantSubscription(
      item,
    );
  }
  return { dependencies, app: createApp(dependencies) };
};

const ownerCookie = (
  app: ReturnType<typeof createApp>,
  tenantId: string,
): Promise<string> =>
  loginAs(app, `owner-${tenantId}@example.test`, OWNER_PASSWORD);

const collectKeys = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.flatMap(collectKeys);
  if (value !== null && typeof value === "object") {
    return Object.entries(value).flatMap(([key, child]) => [
      key,
      ...collectKeys(child),
    ]);
  }
  return [];
};

const hasAnyRows = async (
  dependencies: AppDependencies,
  tenantId: string,
): Promise<boolean> =>
  Object.values(await dependencies.tenantData.exportAll(tenantId)).some(
    (rows) => rows.length > 0,
  );

describe("GET /api/tenant-export", () => {
  it("contains the own tenant's cases, documents, consultations, users, roles and organizations and none of another tenant's", async () => {
    const { app } = await createFixture({
      productName: "判断ナレッジ",
      tenantDataDeletionEnabled: false,
      clock: new TestClock(new Date("2026-02-01T00:00:00.000Z")),
    });
    const cookie = await ownerCookie(app, "tenant-a");
    const response = await call(app, cookie, "GET", "/api/tenant-export");
    expect(response.status).toBe(200);
    const text = await response.text();
    for (const own of [
      "資料-tenant-a",
      "状況-tenant-a",
      "相談-tenant-a",
      "member-tenant-a@example.test",
      "役割-tenant-a",
      "組織-tenant-a",
    ]) {
      expect(text).toContain(own);
    }
    for (const other of [
      "tenant-b",
      "資料-tenant-b",
      "状況-tenant-b",
      "相談-tenant-b",
      "member-tenant-b@example.test",
      "役割-tenant-b",
      "組織-tenant-b",
    ]) {
      expect(text).not.toContain(other);
    }
  });

  it("holds no password hash, secret key name or secret value", async () => {
    const { app, dependencies } = await createFixture({
      productName: "判断ナレッジ",
      tenantDataDeletionEnabled: false,
      clock: new TestClock(new Date("2026-02-01T00:00:00.000Z")),
    });
    const secretValue = "plain-client-secret-value";
    await dependencies.tenantOidcConnectionRepository.saveTenantOidcConnection({
      tenantId: "tenant-a",
      issuer: "https://idp.example.test",
      clientId: "client-a",
      encryptedClientSecret: await secretCipher.encrypt(secretValue),
      enabled: true,
    });
    const cookie = await ownerCookie(app, "tenant-a");
    const response = await call(app, cookie, "GET", "/api/tenant-export");
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).not.toContain("hash-of-tenant-a-password");
    expect(text).not.toContain(secretValue);
    expect(text).not.toContain(await secretCipher.encrypt(secretValue));
    const forbiddenKeys = /hash|secret|password|token|cipher/i;
    expect(
      collectKeys(JSON.parse(text)).filter((key) => forbiddenKeys.test(key)),
    ).toEqual([]);
  });

  it("answers 403 to a user without exportTenantData", async () => {
    const { app } = await createFixture({
      productName: "判断ナレッジ",
      tenantDataDeletionEnabled: false,
      clock: new TestClock(new Date("2026-02-01T00:00:00.000Z")),
    });
    const ownerSession = await ownerCookie(app, "tenant-a");
    const viewerCookie = await createUserWithPermissions(app, ownerSession, {
      email: "viewer-tenant-a@example.test",
      permissions: ["viewJudgmentCases"],
      viewableOrganizationNames: [],
      organizationNames: [],
    });
    const response = await call(app, viewerCookie, "GET", "/api/tenant-export");
    expect(response.status).toBe(403);
  });

  it("returns the original file bytes of an own document", async () => {
    const { app } = await createFixture({
      productName: "判断ナレッジ",
      tenantDataDeletionEnabled: false,
      clock: new TestClock(new Date("2026-02-01T00:00:00.000Z")),
    });
    const cookie = await ownerCookie(app, "tenant-a");
    const response = await call(
      app,
      cookie,
      "GET",
      "/api/tenant-export/documents/doc-tenant-a",
    );
    expect(response.status).toBe(200);
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(Array.from(bytes)).toEqual(Array.from(documentBytes("tenant-a")));
  });

  it("lists the own tenant's consultation attachment rows without the storage key", async () => {
    const { app } = await createFixture({
      productName: "判断ナレッジ",
      tenantDataDeletionEnabled: false,
      clock: new TestClock(new Date("2026-02-01T00:00:00.000Z")),
    });
    const cookie = await ownerCookie(app, "tenant-a");
    const response = await call(app, cookie, "GET", "/api/tenant-export");
    expect(response.status).toBe(200);
    const data = JSON.parse(await response.text());
    expect(data.consultation_attachment).toEqual([
      expect.objectContaining({
        id: "attachment-tenant-a",
        fileName: "添付-tenant-a.csv",
        mediaType: "text/csv",
        byteSize: attachmentBytes("tenant-a").length,
      }),
    ]);
    expect(JSON.stringify(data)).not.toContain("attachments/tenant-a");
  });

  it("downloads the original bytes of an attachment of the own tenant from the export", async () => {
    const { app } = await createFixture({
      productName: "判断ナレッジ",
      tenantDataDeletionEnabled: false,
      clock: new TestClock(new Date("2026-02-01T00:00:00.000Z")),
    });
    const cookie = await ownerCookie(app, "tenant-a");
    const response = await call(
      app,
      cookie,
      "GET",
      "/api/tenant-export/consultation-attachments/attachment-tenant-a",
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/csv");
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(Array.from(bytes)).toEqual(Array.from(attachmentBytes("tenant-a")));
  });

  it("answers 404 for an attachment of another tenant", async () => {
    const { app } = await createFixture({
      productName: "判断ナレッジ",
      tenantDataDeletionEnabled: false,
      clock: new TestClock(new Date("2026-02-01T00:00:00.000Z")),
    });
    const cookie = await ownerCookie(app, "tenant-a");
    const response = await call(
      app,
      cookie,
      "GET",
      "/api/tenant-export/consultation-attachments/attachment-tenant-b",
    );
    expect(response.status).toBe(404);
  });

  it("answers 404 for a file of another tenant", async () => {
    const { app } = await createFixture({
      productName: "判断ナレッジ",
      tenantDataDeletionEnabled: false,
      clock: new TestClock(new Date("2026-02-01T00:00:00.000Z")),
    });
    const cookie = await ownerCookie(app, "tenant-a");
    const response = await call(
      app,
      cookie,
      "GET",
      "/api/tenant-export/documents/doc-tenant-b",
    );
    expect(response.status).toBe(404);
  });
});

describe("runTenantLifecycle (scheduled tenant data deletion)", () => {
  it("deletes nothing one second before the deletion date", async () => {
    const clock = new TestClock(ENDED_AT);
    const { dependencies } = await createFixture({
      productName: "判断ナレッジ",
      tenantDataDeletionEnabled: true,
      clock,
      subscriptions: [subscription("tenant-a", {})],
    });
    expect(await hasAnyRows(dependencies, "tenant-a")).toBe(true);
    clock.set(new Date(DELETION_DATE.getTime() - ONE_SECOND_MS));
    await runTenantLifecycle(dependencies);
    expect(await hasAnyRows(dependencies, "tenant-a")).toBe(true);
    expect(
      await dependencies.fileStorage.getFile("doc-tenant-a"),
    ).not.toBeNull();
  });

  it("removes all rows and files of the tenant on the deletion date and leaves another tenant alone", async () => {
    const clock = new TestClock(ENDED_AT);
    const { dependencies } = await createFixture({
      productName: "判断ナレッジ",
      tenantDataDeletionEnabled: true,
      clock,
      subscriptions: [subscription("tenant-a", {})],
    });
    expect(await hasAnyRows(dependencies, "tenant-a")).toBe(true);
    expect(
      await dependencies.fileStorage.getFile("doc-tenant-a"),
    ).not.toBeNull();
    clock.set(DELETION_DATE);
    await runTenantLifecycle(dependencies);
    expect(await hasAnyRows(dependencies, "tenant-a")).toBe(false);
    expect(await dependencies.fileStorage.getFile("doc-tenant-a")).toBeNull();
    expect(await hasAnyRows(dependencies, "tenant-b")).toBe(true);
    expect(
      await dependencies.fileStorage.getFile("doc-tenant-b"),
    ).not.toBeNull();
  });

  it.each([
    {
      name: "an active tenant whose period ends on the deletion date",
      subscriptions: [
        subscription("tenant-a", {
          status: "active",
          cancelAtPeriodEnd: true,
          currentPeriodEnd: ENDED_AT,
          endedAt: null,
        }),
      ],
    },
    {
      name: "an ended tenant past the deletion date",
      subscriptions: [subscription("tenant-a", {})],
    },
    {
      name: "a tenant without a subscription",
      subscriptions: [],
    },
  ])(
    "deletes nothing with tenantDataDeletionEnabled false for $name",
    async ({ subscriptions }) => {
      const clock = new TestClock(LATER);
      const { dependencies } = await createFixture({
        productName: "判断ナレッジ",
        tenantDataDeletionEnabled: false,
        clock,
        subscriptions,
      });
      expect(await hasAnyRows(dependencies, "tenant-a")).toBe(true);
      await runTenantLifecycle(dependencies);
      expect(await hasAnyRows(dependencies, "tenant-a")).toBe(true);
      expect(
        await dependencies.fileStorage.getFile("doc-tenant-a"),
      ).not.toBeNull();
    },
  );

  it("deletes nothing for a tenant without a subscription even when tenantDataDeletionEnabled is true", async () => {
    const clock = new TestClock(LATER);
    const { dependencies } = await createFixture({
      productName: "判断ナレッジ",
      tenantDataDeletionEnabled: true,
      clock,
      subscriptions: [],
    });
    await runTenantLifecycle(dependencies);
    expect(await hasAnyRows(dependencies, "tenant-a")).toBe(true);
    expect(
      await dependencies.fileStorage.getFile("doc-tenant-a"),
    ).not.toBeNull();
  });

  it("processes the next tenant when one tenant fails and fails the run at the end", async () => {
    const deleted: string[] = [];
    const tenantData: TenantDataPort = {
      exportAll: async () => ({}),
      deleteAll: async (tenantId: string) => {
        if (tenantId === "tenant-a") {
          throw new Error("deletion failed for tenant-a");
        }
        deleted.push(tenantId);
      },
    };
    const clock = new TestClock(DELETION_DATE);
    const { dependencies } = await createFixture({
      productName: "判断ナレッジ",
      tenantDataDeletionEnabled: true,
      clock,
      tenantData,
      subscriptions: [
        subscription("tenant-a", {}),
        subscription("tenant-b", {}),
      ],
    });
    await expect(runTenantLifecycle(dependencies)).rejects.toThrow();
    expect(deleted).toEqual(["tenant-b"]);
  });

  it("is harmless when run a second time on the same day", async () => {
    const deleteCalls: string[] = [];
    const tenantData: TenantDataPort = {
      exportAll: async () => ({}),
      deleteAll: async (tenantId: string) => {
        deleteCalls.push(tenantId);
      },
    };
    const clock = new TestClock(DELETION_DATE);
    const { dependencies } = await createFixture({
      productName: "判断ナレッジ",
      tenantDataDeletionEnabled: true,
      clock,
      tenantData,
      subscriptions: [subscription("tenant-a", {})],
    });
    await runTenantLifecycle(dependencies);
    const callsAfterFirstRun = [...deleteCalls];
    await expect(runTenantLifecycle(dependencies)).resolves.toBeUndefined();
    expect(deleteCalls).toEqual(callsAfterFirstRun);
  });
});
