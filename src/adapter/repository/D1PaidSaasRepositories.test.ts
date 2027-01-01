import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import type { Role } from "../../domain/entity/Role.js";
import type { Tenant } from "../../domain/entity/Tenant.js";
import type { TenantSubscription } from "../../domain/entity/TenantSubscription.js";
import type { User } from "../../domain/entity/User.js";
import type {
  D1DatabaseLike,
  D1Statement,
} from "./D1JudgmentCaseRepository.js";
import { D1LoginChallengeRepository } from "./D1LoginChallengeRepository.js";
import { D1PasswordResetRequestRepository } from "./D1PasswordResetRequestRepository.js";
import { D1SignupRequestRepository } from "./D1SignupRequestRepository.js";
import { D1StripeWebhookEventRepository } from "./D1StripeWebhookEventRepository.js";
import { D1TenantSubscriptionRepository } from "./D1TenantSubscriptionRepository.js";
import { D1TenantUsageRepository } from "./D1TenantUsageRepository.js";
import { D1UserRepository } from "./D1UserRepository.js";
import { D1UserTotpFactorRepository } from "./D1UserTotpFactorRepository.js";

const migrationSql = (name: string): string =>
  readFileSync(new URL(`../../../migrations/${name}`, import.meta.url), "utf8");

const createSqliteDatabase = (): DatabaseSync => {
  const database = new DatabaseSync(":memory:");
  for (const name of [
    "0001_init.sql",
    "0002_runtime.sql",
    "0009_paid_saas.sql",
    "0010_pending_subscription_plan.sql",
    "0011_subscription_state_observed_at.sql",
  ])
    database.exec(migrationSql(name));
  return database;
};

const asD1Database = (database: DatabaseSync): D1DatabaseLike => {
  let batchQueue: Promise<unknown> = Promise.resolve();
  return {
    prepare(sql: string) {
      const statement = database.prepare(sql);
      let parameters: (string | number | null)[] = [];
      const bound = {
        bind(...values: (string | number | null)[]) {
          parameters = values;
          return bound;
        },
        async all() {
          return {
            results: statement.all(...parameters) as Record<string, unknown>[],
          };
        },
        async first() {
          return (
            (statement.get(...parameters) as
              | Record<string, unknown>
              | undefined) ?? null
          );
        },
        async run() {
          const result = statement.run(...parameters);
          return { success: true, meta: { changes: Number(result.changes) } };
        },
      };
      return bound as unknown as ReturnType<D1DatabaseLike["prepare"]>;
    },
    batch(statements: D1Statement[]) {
      const result = batchQueue.then(async () => {
        database.exec("BEGIN");
        try {
          const results: unknown[] = [];
          for (const statement of statements)
            results.push(await statement.run());
          database.exec("COMMIT");
          return results;
        } catch (error) {
          database.exec("ROLLBACK");
          throw error;
        }
      });
      batchQueue = result.catch(() => undefined);
      return result;
    },
  };
};

const seedTenantAndOwner = (database: DatabaseSync): void => {
  database.exec(`
    INSERT INTO tenant (id, name) VALUES ('tenant-a', 'テナントA');
    INSERT INTO role (id, tenant_id, name, kind, permissions)
      VALUES ('role-owner-a', 'tenant-a', 'Owner', 'owner', '[]');
    INSERT INTO user_account (id, tenant_id, email, name, password_hash, status)
      VALUES ('user-a', 'tenant-a', 'owner@example.test', 'オーナー', 'hash', 'active');
  `);
};

const at = new Date("2026-12-28T09:00:00.000Z");
const later = new Date("2026-12-28T10:00:00.000Z");

const tenantRow: Tenant = {
  id: "tenant-signup",
  name: "新しいテナント",
  loginMethods: ["password"],
  allowedEmailDomain: null,
  totpRequired: false,
};

const ownerRole: Role = {
  id: "role-owner-tenant-signup",
  name: "Owner",
  kind: "owner",
  permissions: ["manageUsers"],
  tenantId: "tenant-signup",
};

const pendingSubscription = (
  tenantId: string,
  planCode: string | null,
): TenantSubscription => ({
  tenantId,
  planCode,
  status: "pendingPayment",
  stripeCustomerId: null,
  stripeSubscriptionId: null,
  currentPeriodStart: null,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  startedAt: null,
  endedAt: null,
  dataDeletedAt: null,
});

const userOf = (id: string, tenantId: string, email: string): User => ({
  id,
  email,
  name: "利用者",
  passwordHash: "hash",
  status: "active",
  tenantId,
  roleIds: ["role-owner-a"],
  organizationIds: [],
  viewableOrganizationIds: [],
});

describe("D1SignupRequestRepository.completeSignup against the D1 schema migrations", () => {
  it("creates the tenant once when two parallel calls consume the same token", async () => {
    const database = createSqliteDatabase();
    const repository = new D1SignupRequestRepository(asD1Database(database));
    await repository.saveSignupRequest({
      id: "signup-1",
      email: "new-owner@example.test",
      tokenHash: "token-hash-1",
      expiresAt: later,
      consumedAt: null,
    });
    const completion = (tenantId: string, userId: string) => ({
      tokenHash: "token-hash-1",
      now: at,
      tenant: { ...tenantRow, id: tenantId },
      ownerRole: { ...ownerRole, id: `role-${tenantId}`, tenantId },
      user: {
        ...userOf(userId, tenantId, "new-owner@example.test"),
        roleIds: [`role-${tenantId}`],
      },
      subscription: pendingSubscription(tenantId, null),
      termsAgreement: {
        id: `terms-agreement-${tenantId}`,
        tenantId,
        userId,
        termsOfServiceVersion: "tos-2026-06",
        privacyPolicyVersion: "privacy-2026-06",
        agreedAt: at,
      },
    });

    const results = await Promise.all([
      repository.completeSignup(completion("tenant-one", "user-one")),
      repository.completeSignup(completion("tenant-two", "user-two")),
    ]);

    expect(results.filter(Boolean)).toHaveLength(1);
    const tenants = database
      .prepare("SELECT COUNT(*) AS count FROM tenant WHERE name = ?")
      .get("新しいテナント") as { count: number };
    expect(tenants.count).toBe(1);
    const agreements = database
      .prepare("SELECT COUNT(*) AS count FROM terms_agreement")
      .get() as { count: number };
    expect(agreements.count).toBe(1);
    const found = await repository.findSignupRequestByTokenHash("token-hash-1");
    expect(found?.consumedAt?.toISOString()).toBe(at.toISOString());
  });
});

describe("D1TenantSubscriptionRepository against the D1 schema migrations", () => {
  it("stores and reads a pending subscription without a plan", async () => {
    const database = createSqliteDatabase();
    seedTenantAndOwner(database);
    const repository = new D1TenantSubscriptionRepository(
      asD1Database(database),
    );
    await repository.saveTenantSubscription(
      pendingSubscription("tenant-a", null),
    );

    const found = await repository.findTenantSubscription("tenant-a");
    expect(found?.planCode).toBeNull();
    expect(found?.status).toBe("pendingPayment");
  });

  it("stores the chosen plan of a pending subscription", async () => {
    const database = createSqliteDatabase();
    seedTenantAndOwner(database);
    const repository = new D1TenantSubscriptionRepository(
      asD1Database(database),
    );
    await repository.saveTenantSubscription(
      pendingSubscription("tenant-a", "standard"),
    );

    const found = await repository.findTenantSubscription("tenant-a");
    expect(found?.planCode).toBe("standard");
  });
});

describe("D1StripeWebhookEventRepository.claimStripeWebhookEvent against the D1 schema migrations", () => {
  it("lets exactly one of two parallel claims of the same event through", async () => {
    const database = createSqliteDatabase();
    const repository = new D1StripeWebhookEventRepository(
      asD1Database(database),
    );
    const claim = () =>
      repository.claimStripeWebhookEvent({
        eventId: "evt_1",
        claimedAt: at,
        staleBefore: new Date("2026-12-28T08:55:00.000Z"),
      });

    const results = await Promise.all([claim(), claim()]);

    expect(results.filter(Boolean)).toHaveLength(1);
  });
});

describe("D1TenantUsageRepository.incrementIfBelow against the D1 schema migrations", () => {
  const periodStart = new Date("2026-12-01T00:00:00.000Z");

  it("admits exactly the remaining uses when parallel calls race for the last one", async () => {
    const database = createSqliteDatabase();
    seedTenantAndOwner(database);
    const repository = new D1TenantUsageRepository(asD1Database(database));
    const increment = () =>
      repository.incrementIfBelow({
        tenantId: "tenant-a",
        periodStart,
        kind: "consultation",
        limit: 2,
      });

    const results = await Promise.all([
      increment(),
      increment(),
      increment(),
      increment(),
    ]);

    expect(results.filter(Boolean)).toHaveLength(2);
    const usage = await repository.findTenantUsagePeriod(
      "tenant-a",
      periodStart,
    );
    expect(usage?.consultationCount).toBe(2);
  });

  it("gives the reserved use back with decrement", async () => {
    const database = createSqliteDatabase();
    seedTenantAndOwner(database);
    const repository = new D1TenantUsageRepository(asD1Database(database));
    await repository.incrementIfBelow({
      tenantId: "tenant-a",
      periodStart,
      kind: "documentExtraction",
      limit: 1,
    });

    await repository.decrement({
      tenantId: "tenant-a",
      periodStart,
      kind: "documentExtraction",
    });

    const usage = await repository.findTenantUsagePeriod(
      "tenant-a",
      periodStart,
    );
    expect(usage?.documentExtractionCount).toBe(0);
    expect(
      await repository.incrementIfBelow({
        tenantId: "tenant-a",
        periodStart,
        kind: "documentExtraction",
        limit: 1,
      }),
    ).toBe(true);
  });
});

describe("D1UserRepository.saveUserWithinLimit against the D1 schema migrations", () => {
  it("saves exactly one of two parallel users when the tenant has one seat left", async () => {
    const database = createSqliteDatabase();
    seedTenantAndOwner(database);
    const repository = new D1UserRepository(asD1Database(database));

    const results = await Promise.all([
      repository.saveUserWithinLimit(
        userOf("user-b", "tenant-a", "member-b@example.test"),
        2,
      ),
      repository.saveUserWithinLimit(
        userOf("user-c", "tenant-a", "member-c@example.test"),
        2,
      ),
    ]);

    expect(results.filter(Boolean)).toHaveLength(1);
    const count = database
      .prepare("SELECT COUNT(*) AS count FROM user_account WHERE tenant_id = ?")
      .get("tenant-a") as { count: number };
    expect(count.count).toBe(2);
  });
});

describe("D1LoginChallengeRepository.consumeLoginChallenge against the D1 schema migrations", () => {
  it("lets exactly one of two parallel consumptions of a challenge through", async () => {
    const database = createSqliteDatabase();
    seedTenantAndOwner(database);
    const repository = new D1LoginChallengeRepository(asD1Database(database));
    await repository.saveLoginChallenge({
      id: "challenge-1",
      userId: "user-a",
      tenantId: "tenant-a",
      tokenHash: "challenge-hash-1",
      expiresAt: later,
      purpose: "totp",
    });

    const results = await Promise.all([
      repository.consumeLoginChallenge("challenge-1"),
      repository.consumeLoginChallenge("challenge-1"),
    ]);

    expect(results.filter(Boolean)).toHaveLength(1);
  });
});

describe("D1PasswordResetRequestRepository.consumePasswordResetRequest against the D1 schema migrations", () => {
  it("lets exactly one of two parallel consumptions of a reset link through", async () => {
    const database = createSqliteDatabase();
    seedTenantAndOwner(database);
    const repository = new D1PasswordResetRequestRepository(
      asD1Database(database),
    );
    await repository.savePasswordResetRequest({
      id: "reset-1",
      userId: "user-a",
      tokenHash: "reset-hash-1",
      expiresAt: later,
      consumedAt: null,
    });

    const results = await Promise.all([
      repository.consumePasswordResetRequest("reset-1", at),
      repository.consumePasswordResetRequest("reset-1", at),
    ]);

    expect(results.filter(Boolean)).toHaveLength(1);
  });
});

describe("D1UserTotpFactorRepository against the D1 schema migrations", () => {
  const factor = {
    userId: "user-a",
    encryptedSecret: "encrypted-secret",
    confirmedAt: at,
    lastUsedTimeStep: null,
    failedAttemptCount: 0,
    lockedUntil: null,
    recoveryCodeHashes: ["recovery-hash-1"],
  };

  it("accepts exactly one of two parallel uses of the same time step", async () => {
    const database = createSqliteDatabase();
    seedTenantAndOwner(database);
    const repository = new D1UserTotpFactorRepository(asD1Database(database));
    await repository.saveUserTotpFactor(factor);

    const results = await Promise.all([
      repository.acceptTotpTimeStep("user-a", 100),
      repository.acceptTotpTimeStep("user-a", 100),
    ]);

    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it("consumes exactly one of two parallel uses of the same recovery code", async () => {
    const database = createSqliteDatabase();
    seedTenantAndOwner(database);
    const repository = new D1UserTotpFactorRepository(asD1Database(database));
    await repository.saveUserTotpFactor(factor);

    const results = await Promise.all([
      repository.consumeRecoveryCodeHash("user-a", "recovery-hash-1"),
      repository.consumeRecoveryCodeHash("user-a", "recovery-hash-1"),
    ]);

    expect(results.filter(Boolean)).toHaveLength(1);
    const saved = await repository.findUserTotpFactor("user-a");
    expect(saved?.recoveryCodeHashes).toEqual([]);
  });
});
