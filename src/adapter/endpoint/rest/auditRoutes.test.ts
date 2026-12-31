import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { SubscriptionPlan } from "../../../domain/entity/SubscriptionPlan.js";
import type { TenantSubscription } from "../../../domain/entity/TenantSubscription.js";
import type {
  Clock,
  MailMessage,
  PaidSaasConfig,
  PaymentPort,
} from "../../../domain/usecase/adapter-interface/paidSaasPorts.js";
import { bootstrapTenant } from "../../../domain/usecase/bootstrapTenant.js";
import { createInMemoryDependencies } from "../../repository/createInMemoryDependencies.js";
import { InMemoryLegalDocuments } from "../../repository/InMemoryLegalDocuments.js";
import { InMemorySecretCipher } from "../../repository/InMemorySecretCipher.js";
import { createApp } from "./createApp.js";
import { createUserWithPermissions } from "./testSupport/apiFixture.js";

const APP_BASE_URL = "https://app.example";
const CLIENT_IP = "203.0.113.7";
const T0 = new Date("2026-03-01T00:00:00.000Z");
const STEP_MS = 1000;
const OWNER_A = "owner-tenant-a@example.test";
const OWNER_B = "owner-tenant-b@example.test";
const OWNER_PASSWORD = "owner-password-123";
const MEMBER_EMAIL = "member-tenant-a@example.test";
const MEMBER_PASSWORD = "member-password-123";
const NEW_PASSWORD = "new-password-456";
const OIDC_SECRET = "oidc-client-secret-value-789";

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

const paidSaas: PaidSaasConfig = {
  enabled: true,
  plans: [plan],
  appBaseUrl: APP_BASE_URL,
  errorNotificationTo: null,
  contactEmail: "contact@example.test",
  productName: "判断ナレッジ",
  tenantDataDeletionEnabled: false,
  legalVersions: {
    termsOfService: "2026-01",
    privacyPolicy: "2026-01",
    commercialTransactions: "2026-01",
  },
};

class TestClock implements Clock {
  private current: Date;

  constructor(initial: Date) {
    this.current = new Date(initial.getTime());
  }

  now(): Date {
    return new Date(this.current.getTime());
  }

  advance(milliseconds: number): void {
    this.current = new Date(this.current.getTime() + milliseconds);
  }
}

const payment: PaymentPort = {
  createCustomer: async ({ tenantId }) => `cus_${tenantId}`,
  createCheckoutSession: async () => "https://checkout.example.test/session-1",
  createPortalSession: async () => "https://billing.example.test/portal-1",
  listCustomerSubscriptions: async () => [],
  listOpenCheckoutSessions: async () => [],
  expireCheckoutSession: async () => {
    throw new Error("not used in audit tests");
  },
  openInvoiceUrl: async () => null,
  getSubscription: async () => {
    throw new Error("not used in audit tests");
  },
  verifyWebhook: async () => {
    throw new Error("not used in audit tests");
  },
};

type AuditEntryJson = {
  id: string;
  tenantId: string;
  actorUserId: string | null;
  actorEmail: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  targetName: string | null;
  occurredAt: string;
  ipAddress: string | null;
};

const base32Decode = (input: string): Buffer => {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bytes: number[] = [];
  let value = 0;
  let bits = 0;
  for (const char of input.replace(/=+$/, "").toUpperCase()) {
    const index = alphabet.indexOf(char);
    if (index < 0) throw new Error("secret is not base32");
    value = ((value << 5) | index) & 0xfffff;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
};

const totpCode = (secret: string, at: Date): string => {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at.getTime() / 1000 / 30)));
  const digest = createHmac("sha1", base32Decode(secret))
    .update(counter)
    .digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    (digest[offset + 1] << 16) |
    (digest[offset + 2] << 8) |
    digest[offset + 3];
  return String(binary % 1_000_000).padStart(6, "0");
};

const send = (
  app: ReturnType<typeof createApp>,
  cookie: string | null,
  method: string,
  path: string,
  body?: unknown,
  ip: string | null = CLIENT_IP,
) => {
  const headers = new Headers();
  if (cookie) headers.set("cookie", cookie);
  if (ip) headers.set("cf-connecting-ip", ip);
  if (body !== undefined) headers.set("content-type", "application/json");
  return app.request(
    new Request(`${APP_BASE_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
};

const signIn = async (
  app: ReturnType<typeof createApp>,
  email: string,
  password: string,
): Promise<string> => {
  const response = await send(app, null, "POST", "/api/session", {
    email,
    password,
  });
  return response.headers.get("set-cookie") ?? "";
};

const listEntries = async (
  app: ReturnType<typeof createApp>,
  cookie: string,
  query = "",
): Promise<AuditEntryJson[]> => {
  const response = await send(
    app,
    cookie,
    "GET",
    `/api/audit-log?limit=100${query}`,
  );
  const body = (await response.json()) as { items: AuditEntryJson[] };
  return body.items;
};

const secretCipher = new InMemorySecretCipher();

const createWorld = async () => {
  const clock = new TestClock(T0);
  const sent: MailMessage[] = [];
  const dependencies = createInMemoryDependencies({
    secretCipher,
    clock,
    paidSaas,
    payment,
    legalDocuments: new InMemoryLegalDocuments({
      termsOfService: {
        version: paidSaas.legalVersions.termsOfService,
        bodyMarkdown: "# 利用規約",
      },
      privacyPolicy: {
        version: paidSaas.legalVersions.privacyPolicy,
        bodyMarkdown: "# プライバシーポリシー",
      },
      commercialTransactions: {
        version: paidSaas.legalVersions.commercialTransactions,
        bodyMarkdown: "# 特定商取引法に基づく表記",
      },
    }),
    mail: {
      send: async (message: MailMessage) => {
        sent.push(message);
      },
    },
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
  await dependencies.tenantOidcConnectionRepository.saveTenantOidcConnection({
    tenantId: "tenant-a",
    issuer: "https://idp.example.test",
    clientId: "client-a",
    encryptedClientSecret: await secretCipher.encrypt("old-secret"),
    enabled: true,
  });
  const app = createApp(dependencies);
  const ownerCookie = await signIn(app, OWNER_A, OWNER_PASSWORD);
  const ownerBCookie = await signIn(app, OWNER_B, OWNER_PASSWORD);
  return { app, clock, dependencies, sent, ownerCookie, ownerBCookie };
};

type World = Awaited<ReturnType<typeof createWorld>>;

const createMember = async (world: World): Promise<string> => {
  const response = await send(
    world.app,
    world.ownerCookie,
    "POST",
    "/api/users",
    {
      email: MEMBER_EMAIL,
      name: "メンバー",
      roleIds: [],
      organizationIds: [],
      viewableOrganizationIds: [],
      password: MEMBER_PASSWORD,
    },
  );
  return ((await response.json()) as { id: string }).id;
};

const createRole = async (world: World, name: string): Promise<string> => {
  const response = await send(
    world.app,
    world.ownerCookie,
    "POST",
    "/api/roles",
    {
      name,
      permissions: ["viewJudgmentCases"],
    },
  );
  return ((await response.json()) as { id: string }).id;
};

const createOrganization = async (
  world: World,
  name: string,
): Promise<string> => {
  const response = await send(
    world.app,
    world.ownerCookie,
    "POST",
    "/api/organizations",
    { name },
  );
  return ((await response.json()) as { id: string }).id;
};

const enableTotp = async (world: World, cookie: string): Promise<string> => {
  const enrollment = await send(world.app, cookie, "POST", "/api/me/totp");
  const { secret } = (await enrollment.json()) as { secret: string };
  world.clock.advance(STEP_MS);
  await send(world.app, cookie, "POST", "/api/me/totp/confirm", {
    code: totpCode(secret, world.clock.now()),
  });
  return secret;
};

type Scenario = {
  name: string;
  readFromRepository?: true;
  prepare: (world: World) => Promise<{
    actorEmail: string | null;
    run: () => Promise<string | null>;
  }>;
};

const scenarios: Scenario[] = [
  {
    name: "login",
    prepare: async (world) => ({
      actorEmail: OWNER_A,
      run: async () => {
        await signIn(world.app, OWNER_A, OWNER_PASSWORD);
        return null;
      },
    }),
  },
  {
    name: "failed login",
    prepare: async (world) => ({
      actorEmail: OWNER_A,
      run: async () => {
        await send(world.app, null, "POST", "/api/session", {
          email: OWNER_A,
          password: "wrong-password-000",
        });
        return null;
      },
    }),
  },
  {
    name: "user create",
    prepare: async (world) => ({
      actorEmail: OWNER_A,
      run: async () => {
        const response = await send(
          world.app,
          world.ownerCookie,
          "POST",
          "/api/users",
          {
            email: "new-user-tenant-a@example.test",
            name: "新規利用者",
            roleIds: [],
            organizationIds: [],
            viewableOrganizationIds: [],
            password: "new-user-password-123",
          },
        );
        return ((await response.json()) as { id: string }).id;
      },
    }),
  },
  {
    name: "user update",
    prepare: async (world) => {
      const memberId = await createMember(world);
      return {
        actorEmail: OWNER_A,
        run: async () => {
          await send(
            world.app,
            world.ownerCookie,
            "PUT",
            `/api/users/${memberId}`,
            {
              name: "更新後のメンバー",
              roleIds: [],
              organizationIds: [],
              viewableOrganizationIds: [],
            },
          );
          return memberId;
        },
      };
    },
  },
  {
    name: "role create",
    prepare: async (world) => ({
      actorEmail: OWNER_A,
      run: async () => createRole(world, "作成した役割"),
    }),
  },
  {
    name: "role update",
    prepare: async (world) => {
      const roleId = await createRole(world, "更新前の役割");
      return {
        actorEmail: OWNER_A,
        run: async () => {
          await send(
            world.app,
            world.ownerCookie,
            "PUT",
            `/api/roles/${roleId}`,
            {
              name: "更新後の役割",
              permissions: ["viewJudgmentCases", "consult"],
            },
          );
          return roleId;
        },
      };
    },
  },
  {
    name: "role delete",
    prepare: async (world) => {
      const roleId = await createRole(world, "削除する役割");
      return {
        actorEmail: OWNER_A,
        run: async () => {
          await send(
            world.app,
            world.ownerCookie,
            "DELETE",
            `/api/roles/${roleId}`,
          );
          return roleId;
        },
      };
    },
  },
  {
    name: "organization create",
    prepare: async (world) => ({
      actorEmail: OWNER_A,
      run: async () => createOrganization(world, "営業部"),
    }),
  },
  {
    name: "organization update",
    prepare: async (world) => {
      const organizationId = await createOrganization(world, "開発部");
      return {
        actorEmail: OWNER_A,
        run: async () => {
          await send(
            world.app,
            world.ownerCookie,
            "PUT",
            `/api/organizations/${organizationId}`,
            { name: "企画部" },
          );
          return organizationId;
        },
      };
    },
  },
  {
    name: "tenant settings",
    prepare: async (world) => ({
      actorEmail: OWNER_A,
      run: async () => {
        await send(
          world.app,
          world.ownerCookie,
          "PUT",
          "/api/tenant-settings",
          {
            loginMethods: ["password"],
            allowedEmailDomain: "tenant-a.example.test",
          },
        );
        return null;
      },
    }),
  },
  {
    name: "OIDC connection change",
    prepare: async (world) => ({
      actorEmail: OWNER_A,
      run: async () => {
        await send(
          world.app,
          world.ownerCookie,
          "PUT",
          "/api/tenant-oidc-connection",
          {
            issuer: "https://idp.example.test",
            clientId: "client-a-2",
            clientSecret: OIDC_SECRET,
            enabled: true,
          },
        );
        return null;
      },
    }),
  },
  {
    name: "agreement",
    prepare: async (world) => ({
      actorEmail: OWNER_A,
      run: async () => {
        await send(
          world.app,
          world.ownerCookie,
          "POST",
          "/api/subscription/terms-agreements",
          {
            termsOfServiceVersion: "2026-01",
            privacyPolicyVersion: "2026-01",
          },
        );
        return null;
      },
    }),
  },
  {
    name: "subscription checkout",
    readFromRepository: true,
    prepare: async (world) => {
      await send(
        world.app,
        world.ownerCookie,
        "POST",
        "/api/subscription/terms-agreements",
        {
          termsOfServiceVersion: "2026-01",
          privacyPolicyVersion: "2026-01",
        },
      );
      await world.dependencies.tenantSubscriptionRepository.saveTenantSubscription(
        pendingSubscription("tenant-a"),
      );
      return {
        actorEmail: OWNER_A,
        run: async () => {
          await send(
            world.app,
            world.ownerCookie,
            "POST",
            "/api/subscription/checkout-sessions",
            {
              planCode: plan.code,
            },
          );
          return null;
        },
      };
    },
  },
  {
    name: "subscription portal",
    readFromRepository: true,
    prepare: async (world) => {
      await world.dependencies.tenantSubscriptionRepository.saveTenantSubscription(
        pendingSubscription("tenant-a"),
      );
      return {
        actorEmail: OWNER_A,
        run: async () => {
          await send(
            world.app,
            world.ownerCookie,
            "POST",
            "/api/subscription/portal-sessions",
          );
          return null;
        },
      };
    },
  },
  {
    name: "tenant export",
    prepare: async (world) => ({
      actorEmail: OWNER_A,
      run: async () => {
        await send(world.app, world.ownerCookie, "GET", "/api/tenant-export");
        return null;
      },
    }),
  },
  {
    name: "factor on",
    prepare: async (world) => {
      await createMember(world);
      const memberCookie = await signIn(
        world.app,
        MEMBER_EMAIL,
        MEMBER_PASSWORD,
      );
      return {
        actorEmail: MEMBER_EMAIL,
        run: async () => {
          await enableTotp(world, memberCookie);
          return null;
        },
      };
    },
  },
  {
    name: "factor off",
    prepare: async (world) => {
      await createMember(world);
      const memberCookie = await signIn(
        world.app,
        MEMBER_EMAIL,
        MEMBER_PASSWORD,
      );
      await enableTotp(world, memberCookie);
      return {
        actorEmail: MEMBER_EMAIL,
        run: async () => {
          await send(world.app, memberCookie, "DELETE", "/api/me/totp", {
            password: MEMBER_PASSWORD,
          });
          return null;
        },
      };
    },
  },
  {
    name: "password reset",
    prepare: async (world) => {
      await createMember(world);
      await send(
        world.app,
        null,
        "POST",
        "/api/public/password-reset-requests",
        {
          email: MEMBER_EMAIL,
        },
      );
      const token = resetToken(world.sent);
      return {
        actorEmail: MEMBER_EMAIL,
        run: async () => {
          await send(world.app, null, "POST", "/api/public/password-resets", {
            token,
            password: NEW_PASSWORD,
          });
          return null;
        },
      };
    },
  },
];

const pendingSubscription = (tenantId: string): TenantSubscription => ({
  tenantId,
  planCode: plan.code,
  status: "pendingPayment",
  stripeCustomerId: `cus_${tenantId}`,
  stripeSubscriptionId: null,
  currentPeriodStart: null,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  startedAt: null,
  endedAt: null,
  dataDeletedAt: null,
});

const resetToken = (sent: MailMessage[]): string => {
  const match = /token=([A-Za-z0-9_-]+)/.exec(
    sent[sent.length - 1]?.text ?? "",
  );
  if (!match) throw new Error("reset mail carries no token");
  return match[1];
};

describe("audit log entries", () => {
  it.each(scenarios)(
    "records exactly one entry for $name with actor, time from the clock and the cf-connecting-ip address",
    async ({ prepare, readFromRepository }) => {
      const world = await createWorld();
      const planned = await prepare(world);
      const readEntries = async (): Promise<AuditEntryJson[]> =>
        readFromRepository
          ? (
              await world.dependencies.auditLogEntryRepository.listAuditLogEntries(
                { tenantId: "tenant-a", before: null, limit: 100 },
              )
            ).map((entry) => ({
              ...entry,
              occurredAt: entry.occurredAt.toISOString(),
            }))
          : listEntries(world.app, world.ownerCookie);
      const before = (await readEntries()).length;
      world.clock.advance(STEP_MS);
      const targetId = await planned.run();
      const expectedTime = world.clock.now();
      const entries = await readEntries();
      expect(entries.length - before).toBe(1);
      const newest = entries[0];
      expect(newest.actorEmail).toBe(planned.actorEmail);
      expect(newest.ipAddress).toBe(CLIENT_IP);
      expect(new Date(newest.occurredAt).getTime()).toBe(
        expectedTime.getTime(),
      );
      if (targetId !== null) expect(newest.targetId).toBe(targetId);
    },
  );

  it("stores no password, token, code or secret in any entry", async () => {
    const world = await createWorld();
    await createMember(world);
    const memberCookie = await signIn(world.app, MEMBER_EMAIL, MEMBER_PASSWORD);
    const secret = await enableTotp(world, memberCookie);
    await send(
      world.app,
      world.ownerCookie,
      "PUT",
      "/api/tenant-oidc-connection",
      {
        issuer: "https://idp.example.test",
        clientId: "client-a-2",
        clientSecret: OIDC_SECRET,
        enabled: true,
      },
    );
    await send(world.app, null, "POST", "/api/public/password-reset-requests", {
      email: MEMBER_EMAIL,
    });
    const token = resetToken(world.sent);
    await send(world.app, null, "POST", "/api/public/password-resets", {
      token,
      password: NEW_PASSWORD,
    });
    await send(world.app, null, "POST", "/api/session", {
      email: OWNER_A,
      password: "wrong-password-000",
    });
    const entries = await listEntries(world.app, world.ownerCookie);
    expect(entries.length).toBeGreaterThan(0);
    const text = JSON.stringify(entries);
    for (const forbidden of [
      OWNER_PASSWORD,
      MEMBER_PASSWORD,
      NEW_PASSWORD,
      OIDC_SECRET,
      token,
      secret,
      "wrong-password-000",
    ]) {
      expect(text).not.toContain(forbidden);
    }
    const keyNames = entries.flatMap((entry) => Object.keys(entry));
    expect(
      keyNames.filter((key) => /password|token|code|secret|hash/i.test(key)),
    ).toEqual([]);
  });

  it("shows only the own tenant's entries", async () => {
    const world = await createWorld();
    const organizationOfB = await send(
      world.app,
      world.ownerBCookie,
      "POST",
      "/api/organizations",
      { name: "組織-B" },
    );
    const organizationId = ((await organizationOfB.json()) as { id: string })
      .id;
    const entriesOfA = await listEntries(world.app, world.ownerCookie);
    expect(entriesOfA.some((entry) => entry.targetId === organizationId)).toBe(
      false,
    );
    expect(entriesOfA.every((entry) => entry.tenantId === "tenant-a")).toBe(
      true,
    );
    const entriesOfB = await listEntries(world.app, world.ownerBCookie);
    expect(entriesOfB.some((entry) => entry.targetId === organizationId)).toBe(
      true,
    );
  });

  it("answers 403 to a user without viewAuditLog", async () => {
    const world = await createWorld();
    const viewerCookie = await createUserWithPermissions(
      world.app,
      world.ownerCookie,
      {
        email: "viewer-tenant-a@example.test",
        permissions: ["viewJudgmentCases"],
        viewableOrganizationNames: [],
        organizationNames: [],
      },
    );
    const response = await send(
      world.app,
      viewerCookie,
      "GET",
      "/api/audit-log",
    );
    expect(response.status).toBe(403);
  });

  it("names each target from its own tenant and never shows another tenant's name", async () => {
    const world = await createWorld();
    const organizationOfA = await send(
      world.app,
      world.ownerCookie,
      "POST",
      "/api/organizations",
      { name: "組織-A" },
    );
    const organizationIdOfA = ((await organizationOfA.json()) as { id: string })
      .id;
    const organizationOfB = await send(
      world.app,
      world.ownerBCookie,
      "POST",
      "/api/organizations",
      { name: "組織-B" },
    );
    const organizationIdOfB = ((await organizationOfB.json()) as { id: string })
      .id;
    await world.dependencies.auditLogEntryRepository.saveAuditLogEntry({
      id: "entry-pointing-at-tenant-b",
      tenantId: "tenant-a",
      actorUserId: null,
      actorEmail: null,
      action: "organizationUpdated",
      targetType: "organization",
      targetId: organizationIdOfB,
      occurredAt: world.clock.now(),
      ipAddress: null,
    });
    const entries = await listEntries(world.app, world.ownerCookie);
    const createdOfA = entries.find(
      (entry) =>
        entry.action === "organizationCreated" &&
        entry.targetId === organizationIdOfA,
    );
    expect(createdOfA?.targetName).toBe("組織-A");
    const pointingAtB = entries.find(
      (entry) => entry.id === "entry-pointing-at-tenant-b",
    );
    expect(pointingAtB?.targetName).toBeNull();
    expect(JSON.stringify(entries)).not.toContain("組織-B");
  });

  it("resolves target names with at most one query per target kind", async () => {
    const world = await createWorld();
    await send(world.app, world.ownerCookie, "POST", "/api/organizations", {
      name: "組織-A2",
    });
    const spy = vi.spyOn(
      world.dependencies.auditLogEntryRepository,
      "listAuditLogTargetNames",
    );
    await listEntries(world.app, world.ownerCookie);
    const kinds = spy.mock.calls.map(([input]) => input.kind);
    expect(kinds.length).toBeGreaterThan(0);
    expect(new Set(kinds).size).toBe(kinds.length);
  });

  it("pages newest first with before and limit without skipping or repeating entries", async () => {
    const world = await createWorld();
    for (let index = 1; index <= 5; index += 1) {
      world.clock.advance(STEP_MS);
      await createRole(world, `役割-${index}`);
    }
    const everything = await listEntries(world.app, world.ownerCookie);
    const sorted = [...everything].sort(
      (left, right) =>
        new Date(right.occurredAt).getTime() -
        new Date(left.occurredAt).getTime(),
    );
    expect(everything.map((entry) => entry.id)).toEqual(
      sorted.map((entry) => entry.id),
    );
    const paged: AuditEntryJson[] = [];
    let before: string | null = null;
    for (let guard = 0; guard < 50; guard += 1) {
      const query =
        before === null ? "" : `&before=${encodeURIComponent(before)}`;
      const response = await send(
        world.app,
        world.ownerCookie,
        "GET",
        `/api/audit-log?limit=2${query}`,
      );
      const items = ((await response.json()) as { items: AuditEntryJson[] })
        .items;
      if (items.length === 0) break;
      expect(items.length).toBeLessThanOrEqual(2);
      paged.push(...items);
      before = items[items.length - 1].occurredAt;
    }
    expect(paged.map((entry) => entry.id)).toEqual(
      everything.map((entry) => entry.id),
    );
  });

  it("has no route that creates, changes or removes an entry", async () => {
    const world = await createWorld();
    const before = await listEntries(world.app, world.ownerCookie);
    const target = before[0].id;
    const attempts = [
      send(world.app, world.ownerCookie, "POST", "/api/audit-log", {}),
      send(world.app, world.ownerCookie, "PUT", `/api/audit-log/${target}`, {}),
      send(
        world.app,
        world.ownerCookie,
        "PATCH",
        `/api/audit-log/${target}`,
        {},
      ),
      send(world.app, world.ownerCookie, "DELETE", `/api/audit-log/${target}`),
    ];
    for (const attempt of attempts) {
      const response = await attempt;
      expect(response.status).toBeGreaterThanOrEqual(400);
    }
    const after = await listEntries(world.app, world.ownerCookie);
    expect(after.map((entry) => entry.id)).toEqual(
      before.map((entry) => entry.id),
    );
  });

  it("lets a custom role with viewAuditLog read the log and nothing else it was not given", async () => {
    const world = await createWorld();
    await createOrganization(world, "営業部");
    const viewerCookie = await createUserWithPermissions(
      world.app,
      world.ownerCookie,
      {
        email: "auditor-tenant-a@example.test",
        permissions: ["viewAuditLog"],
        viewableOrganizationNames: ["営業部"],
        organizationNames: [],
      },
    );
    const log = await send(world.app, viewerCookie, "GET", "/api/audit-log");
    expect(log.status).toBe(200);
    const items = ((await log.json()) as { items: AuditEntryJson[] }).items;
    expect(items.some((entry) => entry.actorEmail === OWNER_A)).toBe(true);
    expect(
      (await send(world.app, viewerCookie, "GET", "/api/tenant-export")).status,
    ).toBe(403);
    expect(
      (
        await send(world.app, viewerCookie, "POST", "/api/roles", {
          name: "越権の役割",
          permissions: ["viewJudgmentCases"],
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await send(world.app, viewerCookie, "PUT", "/api/tenant-settings", {
          loginMethods: ["password"],
          allowedEmailDomain: null,
        })
      ).status,
    ).toBe(403);
  });
});
