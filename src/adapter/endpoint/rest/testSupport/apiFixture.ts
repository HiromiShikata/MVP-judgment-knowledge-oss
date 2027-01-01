import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { SeedJudgmentCaseFile } from "../../../../domain/seed/SeedJudgmentCaseFile.js";
import type {
  AppDependencies,
  ConsultationMatchingPort,
  DocumentExtractionPort,
} from "../../../../domain/usecase/adapter-interface/ports.js";
import { bootstrapTenant } from "../../../../domain/usecase/bootstrapTenant.js";
import {
  createD1Dependencies,
  type R2Bucket,
  type WorkerEnv,
} from "../../../repository/createD1Dependencies.js";
import type { D1DatabaseLike } from "../../../repository/D1JudgmentCaseRepository.js";
import { InMemoryPasswordHasher } from "../../../security/InMemoryPasswordHasher.js";
import { createApp } from "../createApp.js";

export const seedJudgmentCases = JSON.parse(
  readFileSync(
    new URL("../../../../../data/seed/judgment-cases.json", import.meta.url),
    "utf8",
  ),
) as SeedJudgmentCaseFile[];

const migrationSql = (name: string): string =>
  readFileSync(
    new URL(`../../../../../migrations/${name}`, import.meta.url),
    "utf8",
  );

const createDatabase = (): DatabaseSync => {
  const database = new DatabaseSync(":memory:");
  database.exec(migrationSql("0001_init.sql"));
  database.exec(migrationSql("0002_runtime.sql"));
  database.exec(migrationSql("0003_attachments.sql"));
  database.exec(migrationSql("0004_consultation_similarity.sql"));
  database.exec(migrationSql("0006_extraction_started_at.sql"));
  database.exec(migrationSql("0007_feature_flags.sql"));
  database.exec(migrationSql("0008_document_registrant.sql"));
  return database;
};

const d1LikePatternLimitBytes = 50;

const assertD1LikePatternLimit = (sql: string, values: unknown[]) => {
  if (!/\b(LIKE|GLOB)\b/i.test(sql)) return;
  for (const value of values)
    if (
      typeof value === "string" &&
      Buffer.byteLength(value, "utf8") > d1LikePatternLimitBytes
    )
      throw new Error(
        "D1_ERROR: LIKE or GLOB pattern too complex: SQLITE_ERROR",
      );
};

const createD1Shim = (database: DatabaseSync): D1DatabaseLike => ({
  prepare(sql: string) {
    const statement = database.prepare(sql);
    let parameters: (string | number | null | Uint8Array)[] = [];
    const prepared = {
      bind(...values: unknown[]) {
        parameters = values.map((value) => {
          if (
            value === null ||
            typeof value === "string" ||
            typeof value === "number" ||
            value instanceof Uint8Array
          )
            return value;
          throw new TypeError("Unsupported SQLite parameter");
        });
        return prepared;
      },
      async all<T = Record<string, unknown>>() {
        assertD1LikePatternLimit(sql, parameters);
        return { results: statement.all(...parameters) as T[] };
      },
      async first<T = Record<string, unknown>>() {
        assertD1LikePatternLimit(sql, parameters);
        return (statement.get(...parameters) as T | undefined) ?? null;
      },
      async run() {
        assertD1LikePatternLimit(sql, parameters);
        statement.run(...parameters);
        return { success: true };
      },
    };
    return prepared;
  },
  async batch(statements) {
    database.exec("BEGIN");
    try {
      for (const statement of statements) await statement.run();
      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
    return statements.map(() => ({ success: true }));
  },
});

const createBucket = (): R2Bucket => {
  const values = new Map<string, Uint8Array>();
  return {
    async get(key) {
      const value = values.get(key);
      return value === undefined
        ? null
        : { arrayBuffer: async () => value.slice().buffer };
    },
    async put(key, value) {
      values.set(
        key,
        value instanceof Uint8Array ? value.slice() : new Uint8Array(value),
      );
    },
    async delete(key) {
      values.delete(key);
    },
  };
};

const matchingStub: ConsultationMatchingPort = {
  async rankJudgmentCases({ candidates, limit }) {
    return candidates.slice(0, limit).map((candidate) => ({
      id: candidate.id,
      similarity: "同じ判断軸",
    }));
  },
};

const extractionStub: DocumentExtractionPort = {
  async extractJudgmentCases() {
    return [];
  },
};

type FixtureOverrides = {
  consultationMatching?: ConsultationMatchingPort | null;
  documentExtraction?: DocumentExtractionPort | null;
  googleLogin?: AppDependencies["googleLogin"];
};

let seededDatabaseImage: Promise<Uint8Array> | null = null;
const seededImage = (): Promise<Uint8Array> => {
  seededDatabaseImage ??= (async () => {
    const database = createDatabase();
    const env: WorkerEnv = {
      DB: createD1Shim(database),
      DOCUMENTS: createBucket(),
    };
    await bootstrapTenant(
      createD1Dependencies(env, {
        passwordHasher: new InMemoryPasswordHasher(),
      }),
      seedInput,
    );
    return database.serialize();
  })();
  return seededDatabaseImage;
};
const seedInput = {
  tenantId: "tenant-a",
  tenantName: "テナントA",
  loginMethods: ["password", "google"] as ("password" | "google")[],
  superAdmin: {
    email: "admin@example.com",
    name: "管理者",
    password: "correct-password-123",
  },
  seedJudgmentCases,
};

export const createApiFixture = async (overrides: FixtureOverrides = {}) => {
  const database = new DatabaseSync(":memory:");
  database.deserialize(await seededImage());
  database
    .prepare("INSERT INTO feature_flag (name, enabled) VALUES (?, ?)")
    .run("document_extraction", 1);
  const env: WorkerEnv = {
    DB: createD1Shim(database),
    DOCUMENTS: createBucket(),
  };
  const dependencies = createD1Dependencies(env, {
    passwordHasher: new InMemoryPasswordHasher(),
  });
  dependencies.consultationMatching = (
    "consultationMatching" in overrides
      ? overrides.consultationMatching
      : matchingStub
  ) as ConsultationMatchingPort;
  dependencies.documentExtraction =
    overrides.documentExtraction === null
      ? null
      : (overrides.documentExtraction ?? extractionStub);
  dependencies.googleLogin = overrides.googleLogin ?? null;
  return { app: createApp(dependencies), dependencies, database };
};

export const loginAs = async (
  app: ReturnType<typeof createApp>,
  email: string,
  password: string,
) => {
  const response = await app.request(
    new Request("https://app.example/api/session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    }),
  );
  return response.headers.get("set-cookie") ?? "";
};

export const call = (
  app: ReturnType<typeof createApp>,
  cookie: string,
  method: string,
  path: string,
  body?: unknown,
) => {
  const headers = new Headers({ cookie });
  if (body !== undefined) headers.set("content-type", "application/json");
  return app.request(
    new Request(`https://app.example${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
};

export const createUserWithPermissions = async (
  app: ReturnType<typeof createApp>,
  adminCookie: string,
  input: {
    email: string;
    permissions: string[];
    viewableOrganizationNames: string[];
    organizationNames: string[];
  },
) => {
  const organizationsResponse = await call(
    app,
    adminCookie,
    "GET",
    "/api/organizations",
  );
  const organizations = (await organizationsResponse.json()) as {
    items: { id: string; name: string }[];
  };
  const organizationId = (names: string[]) =>
    names.map(
      (name) =>
        organizations.items.find((organization) => organization.name === name)
          ?.id ?? "",
    );
  const roleResponse = await call(app, adminCookie, "POST", "/api/roles", {
    name: `role-${input.email}`,
    permissions: input.permissions,
  });
  const role = (await roleResponse.json()) as { id: string };
  const password = "viewer-password-123";
  const userResponse = await call(app, adminCookie, "POST", "/api/users", {
    email: input.email,
    name: `利用者-${input.email}`,
    roleIds: [role.id],
    organizationIds: organizationId(input.organizationNames),
    viewableOrganizationIds: organizationId(input.viewableOrganizationNames),
    password,
  });
  if (userResponse.status !== 201) {
    throw new Error(`Could not create fixture user: ${userResponse.status}`);
  }
  return loginAs(app, input.email, password);
};

export const setDocumentExtractionEnabled = async (
  env: Awaited<ReturnType<typeof createApiFixture>>,
  enabled: boolean | null,
) => {
  if (enabled === null) {
    env.database
      .prepare("DELETE FROM feature_flag WHERE name = ?")
      .run("document_extraction");
    return;
  }
  env.database
    .prepare(
      "INSERT INTO feature_flag (name, enabled) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET enabled = excluded.enabled",
    )
    .run("document_extraction", enabled ? 1 : 0);
};
