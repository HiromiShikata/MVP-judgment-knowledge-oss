import { Buffer } from "node:buffer";
import { beforeAll, describe, expect, it } from "vitest";
import type { TenantSubscription } from "../../../domain/entity/TenantSubscription.js";
import type { Clock } from "../../../domain/usecase/adapter-interface/paidSaasPorts.js";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import { bootstrapTenant } from "../../../domain/usecase/bootstrapTenant.js";
import { documentCreate } from "../../../domain/usecase/documentCreate.js";
import { runTenantLifecycle } from "../../../domain/usecase/lifecycle/runTenantLifecycle.js";
import type { WorkerEnv } from "../../repository/createD1Dependencies.js";
import { call, createApiFixture, loginAs } from "./testSupport/apiFixture.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const PERIOD_END = new Date("2027-01-31T00:00:00.000Z");
const RETENTION_DAYS = 90;
const DOCUMENT_TITLE = "契約期間中の判断";
const OTHER_DOCUMENT_TITLE = "別の会社の判断";
const EXCLUDED_TABLES = ["tenant", "tenant_subscription"];

class SettableClock implements Clock {
  private current: Date;

  constructor(initial: Date) {
    this.current = new Date(initial.getTime());
  }

  now(): Date {
    return new Date(this.current.getTime());
  }

  set(next: Date): void {
    this.current = new Date(next.getTime());
  }
}

const paidWorkerEnv: Partial<WorkerEnv> = {
  PAID_SAAS_ENABLED: "true",
  CONTACT_EMAIL: "contact@example.test",
  STRIPE_TAX_RATE_ID: "txr_test_standard",
  TENANT_DATA_DELETION_ENABLED: "true",
  SUBSCRIPTION_PLANS_JSON: JSON.stringify([
    {
      code: "standard",
      name: "標準",
      description: "標準プラン",
      priceTaxIncludedYen: 11000,
      priceTaxExcludedYen: 10000,
      stripePriceId: "price_test_standard",
      userLimit: 5,
      consultationLimitPerPeriod: 100,
      documentExtractionLimitPerPeriod: 20,
    },
  ]),
  APP_BASE_URL: "https://app.example",
  ERROR_NOTIFICATION_TO: "ops@example.test",
  TERMS_OF_SERVICE_VERSION: "2026-01",
  PRIVACY_POLICY_VERSION: "2026-01",
  COMMERCIAL_TRANSACTIONS_VERSION: "2026-01",
  SECRET_ENCRYPTION_KEY: Buffer.alloc(32, 2).toString("base64"),
  STRIPE_SECRET_KEY: "sk_test_lifecycle",
  STRIPE_WEBHOOK_SECRET: "whsec_lifecycle",
  SES_REGION: "ap-northeast-1",
  SES_ACCESS_KEY_ID: "AKIALIFECYCLE",
  SES_SECRET_ACCESS_KEY: "lifecycle-secret",
  MAIL_FROM_ADDRESS: "noreply@example.test",
  SES_ENDPOINT_URL: "https://email.example.test",
};

const subscription = (
  tenantId: string,
  overrides: Partial<TenantSubscription>,
): TenantSubscription => ({
  tenantId,
  planCode: "standard",
  status: "active",
  stripeCustomerId: `cus_${tenantId}`,
  stripeSubscriptionId: `sub_${tenantId}`,
  currentPeriodStart: null,
  currentPeriodEnd: new Date("2030-01-01T00:00:00.000Z"),
  cancelAtPeriodEnd: false,
  startedAt: null,
  endedAt: null,
  dataDeletedAt: null,
  ...overrides,
});

const OWNER_A_PASSWORD = "owner-a-password-123";
const OWNER_B_PASSWORD = "owner-b-password-123";

const addOwner = async (
  dependencies: AppDependencies,
  input: { tenantId: string; email: string; password: string },
): Promise<void> => {
  await dependencies.userRepository.saveUser({
    id: `user-owner-${input.tenantId}`,
    email: input.email,
    name: "オーナー",
    passwordHash: await dependencies.passwordHasher.hash(input.password),
    status: "active",
    tenantId: input.tenantId,
    roleIds: [`role-owner-${input.tenantId}`],
    organizationIds: [],
    viewableOrganizationIds: [],
  });
};

const paidConfigSwitch = (
  dependencies: AppDependencies,
  tenantDataDeletionEnabled: boolean,
): void => {
  dependencies.paidSaas = {
    ...dependencies.paidSaas,
    tenantDataDeletionEnabled,
  };
};

const rowsOutsideRecords = (exported: Record<string, unknown[]>): number =>
  Object.entries(exported)
    .filter(([table]) => !EXCLUDED_TABLES.includes(table))
    .reduce((count, [, rows]) => count + rows.length, 0);

describe("a cancelled company's data over the D1 and R2 adapters", () => {
  type Fixture = Awaited<ReturnType<typeof createApiFixture>>;
  let app: Fixture["app"];
  let dependencies: Fixture["dependencies"];
  let clock: SettableClock;
  let ownerA: string;
  let ownerB: string;
  // Answers the company gives on day 0, recorded while the days run so that each stage can check them.
  const observed: {
    dayZeroStatus?: number;
    exportStatus?: number;
    dayZeroExport?: string;
  } = {};
  const statusOf = async (cookie: string, path: string) =>
    (await call(app, cookie, "GET", path)).status;
  const companyARows = async () =>
    rowsOutsideRecords(await dependencies.tenantData.exportAll("tenant-a"));
  const companyAFile = () => dependencies.fileStorage.getFile("doc-a");

  beforeAll(async () => {
    const fixture = await createApiFixture({
      workerEnv: paidWorkerEnv,
    });
    app = fixture.app;
    dependencies = fixture.dependencies;
    clock = new SettableClock(new Date(PERIOD_END.getTime() - 1));
    dependencies.clock = clock;

    await bootstrapTenant(dependencies, {
      tenantId: "tenant-b",
      tenantName: "テナントB",
      loginMethods: ["password"],
      superAdmin: {
        email: "super-b@example.test",
        name: "乙",
        password: "super-b-password-123",
      },
      seedJudgmentCases: [],
    });
    await addOwner(dependencies, {
      tenantId: "tenant-a",
      email: "owner-a@example.test",
      password: OWNER_A_PASSWORD,
    });
    await addOwner(dependencies, {
      tenantId: "tenant-b",
      email: "owner-b@example.test",
      password: OWNER_B_PASSWORD,
    });
    await dependencies.tenantSubscriptionRepository.saveTenantSubscription(
      subscription("tenant-a", {
        cancelAtPeriodEnd: true,
        currentPeriodEnd: PERIOD_END,
      }),
    );
    await dependencies.tenantSubscriptionRepository.saveTenantSubscription(
      subscription("tenant-b", {}),
    );
    await documentCreate(
      dependencies.documentRepository,
      dependencies.fileStorage,
      {
        id: "doc-a",
        tenantId: "tenant-a",
        title: DOCUMENT_TITLE,
        kind: "pdf",
        url: null,
        pageCount: 1,
        status: "registered",
      },
      new Uint8Array([1, 2, 3]),
    );
    await documentCreate(
      dependencies.documentRepository,
      dependencies.fileStorage,
      {
        id: "doc-b",
        tenantId: "tenant-b",
        title: OTHER_DOCUMENT_TITLE,
        kind: "pdf",
        url: null,
        pageCount: 1,
        status: "registered",
      },
      new Uint8Array([4, 5, 6]),
    );

    ownerA = await loginAs(app, "owner-a@example.test", OWNER_A_PASSWORD);
    ownerB = await loginAs(app, "owner-b@example.test", OWNER_B_PASSWORD);
  });

  it("stays usable to the last day", async () => {
    expect(await statusOf(ownerA, "/api/documents")).toBe(200);

    for (let day = 0; day <= RETENTION_DAYS - 1; day += 1) {
      clock.set(new Date(PERIOD_END.getTime() + day * DAY_MS));
      await runTenantLifecycle(dependencies);
      if (day === 0) {
        observed.dayZeroStatus = await statusOf(ownerA, "/api/documents");
        const exported = await call(app, ownerA, "GET", "/api/tenant-export");
        observed.exportStatus = exported.status;
        observed.dayZeroExport = await exported.text();
      }
    }
    expect(clock.now().getTime()).toBe(
      PERIOD_END.getTime() + (RETENTION_DAYS - 1) * DAY_MS,
    );
    expect(await companyARows()).toBeGreaterThan(0);
    expect(await companyAFile()).not.toBeNull();
  });

  it("stops after the period end and keeps the Owner's export", () => {
    expect(observed.dayZeroStatus).toBe(402);
    expect(observed.exportStatus).toBe(200);
    expect(observed.dayZeroExport).toContain(DOCUMENT_TITLE);
  });

  it("keeps the company's rows and files on day 90 while the setting is off", async () => {
    clock.set(new Date(PERIOD_END.getTime() + RETENTION_DAYS * DAY_MS));
    paidConfigSwitch(dependencies, false);
    await runTenantLifecycle(dependencies);
    expect(await companyARows()).toBeGreaterThan(0);
    expect(await companyAFile()).not.toBeNull();
  });

  it("deletes the company's rows and files on day 90 while the setting is on", async () => {
    paidConfigSwitch(dependencies, true);
    await runTenantLifecycle(dependencies);
    expect(await companyARows()).toBe(0);
    expect(await companyAFile()).toBeNull();
    expect(
      await dependencies.tenantSubscriptionRepository.findTenantSubscription(
        "tenant-a",
      ),
    ).toBeNull();
    expect(await statusOf(ownerA, "/api/tenant-export")).toBe(401);
    expect(
      rowsOutsideRecords(await dependencies.tenantData.exportAll("tenant-b")),
    ).toBeGreaterThan(0);
    expect(await dependencies.fileStorage.getFile("doc-b")).not.toBeNull();
    expect(await statusOf(ownerB, "/api/documents")).toBe(200);
  });

  it("runs again without changing any company's data", async () => {
    const snapshot = async () =>
      JSON.stringify({
        a: await dependencies.tenantData.exportAll("tenant-a"),
        b: await dependencies.tenantData.exportAll("tenant-b"),
        subscriptionA:
          await dependencies.tenantSubscriptionRepository.findTenantSubscription(
            "tenant-a",
          ),
      });
    const beforeSecondRun = await snapshot();
    await runTenantLifecycle(dependencies);
    expect(await snapshot()).toBe(beforeSecondRun);
    expect(await dependencies.fileStorage.getFile("doc-b")).not.toBeNull();
  });
});
