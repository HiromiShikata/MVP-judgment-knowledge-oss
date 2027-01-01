import { readdir, readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Pbkdf2PasswordHasher } from "../../src/adapter/security/Pbkdf2PasswordHasher.js";
import type { SeedJudgmentCaseFile } from "../../src/domain/seed/SeedJudgmentCaseFile.js";
import { seedRecordIds } from "../../src/domain/seed/seedRecordIds.js";
import { buildProvisionSql } from "./buildProvisionSql.js";
import {
  buildAccessTeardownSql,
  buildAttachmentKeysQuery,
  buildDocumentIdsQuery,
  buildRecordTeardownSql,
  buildTeardownCountQueries,
} from "./buildTeardownSql.js";

const projectRoot = fileURLToPath(new URL("../..", import.meta.url));

const createProvisionedDatabase = async (
  tenantId = "sample",
  seedJudgmentCases?: SeedJudgmentCaseFile[],
  organizationName?: string,
): Promise<DatabaseSync> => {
  const resolvedSeedJudgmentCases =
    seedJudgmentCases ??
    (JSON.parse(
      await readFile(`${projectRoot}/data/seed/judgment-cases.json`, "utf8"),
    ) as SeedJudgmentCaseFile[]);
  const database = new DatabaseSync(":memory:");
  database.exec("PRAGMA foreign_keys = ON");
  const migrationDirectory = `${projectRoot}/migrations`;
  const migrationFiles = (await readdir(migrationDirectory))
    .filter((file) => file.endsWith(".sql"))
    .sort();
  for (const migrationFile of migrationFiles) {
    const migration = await readFile(
      `${migrationDirectory}/${migrationFile}`,
      "utf8",
    );
    for (const statement of migration
      .split(";")
      .map((value) => value.trim())
      .filter(Boolean)) {
      database.exec(statement);
    }
  }

  const sql = await buildProvisionSql(
    {
      tenantId,
      tenantName: "Example Tenant",
      superAdmin: {
        email: "admin@example.test",
        name: "Admin",
        password: "example-super-admin-password-1234",
      },
      owner: {
        email: "owner@example.test",
        name: "Owner",
        password: "example-owner-password-1234",
      },
      member: {
        email: "member@example.test",
        name: "Member",
        password: "example-member-password-1234",
      },
      organizationName,
    },
    resolvedSeedJudgmentCases,
    new Pbkdf2PasswordHasher(1000),
  );
  for (const statement of sql
    .split(";")
    .map((value) => value.trim())
    .filter(Boolean)) {
    database.exec(statement);
  }
  return database;
};

describe("record teardown SQL", () => {
  it("keeps only seeded judgment cases and their deciders", async () => {
    const database = await createProvisionedDatabase();
    const organization = database
      .prepare("SELECT id FROM organization WHERE tenant_id = ? LIMIT 1")
      .get("sample") as { id: string };

    database
      .prepare(
        "INSERT INTO judgment_case (id, tenant_id, document_id, issue_number, article_title, pdf_page, printed_page, decided_on, situation, decision, reason, quote) VALUES (?, ?, NULL, NULL, '', NULL, NULL, NULL, ?, ?, ?, ?)",
      )
      .run(
        "case-recorded",
        "sample",
        "recorded situation",
        "recorded decision",
        "recorded reason",
        "",
      );
    database
      .prepare(
        "INSERT INTO decider (id, tenant_id, organization_id, name) VALUES (?, ?, ?, ?)",
      )
      .run("decider-recorded", "sample", organization.id, "Recorded decider");
    database
      .prepare(
        "INSERT INTO judgment_case_decider (judgment_case_id, decider_id) VALUES (?, ?)",
      )
      .run("case-recorded", "decider-recorded");
    database
      .prepare(
        "INSERT INTO consultation (id, tenant_id, situation) VALUES (?, ?, ?)",
      )
      .run("consultation-recorded", "sample", "recorded consultation");
    database
      .prepare(
        "INSERT INTO consultation_judgment_case (consultation_id, judgment_case_id, rank) VALUES (?, ?, ?), (?, ?, ?)",
      )
      .run(
        "consultation-recorded",
        "case-recorded",
        1,
        "consultation-recorded",
        "case-1",
        2,
      );
    database
      .prepare(
        "INSERT INTO consultation_attachment (id, tenant_id, consultation_id, judgment_case_id, kind, file_name, media_type, byte_size, storage_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        "attachment-recorded",
        "sample",
        "consultation-recorded",
        "case-recorded",
        "document",
        "recorded.csv",
        "text/csv",
        1,
        "recorded.csv",
      );

    const seed = JSON.parse(
      await readFile(`${projectRoot}/data/seed/judgment-cases.json`, "utf8"),
    ) as SeedJudgmentCaseFile[];
    for (const statement of buildRecordTeardownSql(
      "sample",
      seedRecordIds("sample", seed),
    )
      .split(";")
      .map((value) => value.trim())
      .filter(Boolean)) {
      database.exec(statement);
    }

    expect(
      database.prepare("SELECT COUNT(*) AS count FROM consultation").get(),
    ).toEqual({ count: 0 });
    expect(
      database
        .prepare("SELECT COUNT(*) AS count FROM consultation_judgment_case")
        .get(),
    ).toEqual({ count: 0 });
    expect(
      database
        .prepare("SELECT COUNT(*) AS count FROM consultation_attachment")
        .get(),
    ).toEqual({ count: 0 });
    expect(
      database.prepare("SELECT COUNT(*) AS count FROM judgment_case").get(),
    ).toEqual({ count: 24 });
    expect(
      database
        .prepare("SELECT id FROM judgment_case ORDER BY id")
        .all()
        .sort((left, right) =>
          String(left.id).localeCompare(String(right.id), undefined, {
            numeric: true,
          }),
        ),
    ).toEqual(
      Array.from({ length: 24 }, (_, index) => ({ id: `case-${index + 1}` })),
    );
    expect(
      database.prepare("SELECT COUNT(*) AS count FROM decider").get(),
    ).toEqual({ count: 24 });
    expect(
      database
        .prepare(
          "SELECT judgment_case_id FROM judgment_case_decider ORDER BY judgment_case_id",
        )
        .all()
        .sort((left, right) =>
          String(left.judgment_case_id).localeCompare(
            String(right.judgment_case_id),
            undefined,
            { numeric: true },
          ),
        ),
    ).toEqual(
      Array.from({ length: 24 }, (_, index) => ({
        judgment_case_id: `case-${index + 1}`,
      })),
    );
    expect(database.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    database.close();
  });

  it("produces a tenant-scoped attachment key query", () => {
    const query = buildAttachmentKeysQuery("sample");

    expect(query).toMatch(/^SELECT\s+/i);
    expect(query).toMatch(/storage_key/i);
    expect(query).toContain("sample");
    expect(query).not.toMatch(/DELETE\s+/i);
  });

  it("removes recorded documents and related rows while preserving all seed rows", async () => {
    const seed: SeedJudgmentCaseFile[] = [
      {
        organization: "Organization A",
        sourceTitle: "Source A",
        sourceUrl: "https://example.test/a",
        date: "2026-01-01",
        situation: "Situation A",
        decision: "Decision A",
        reason: "Reason A",
        criteria: ["shared"],
        quote: "Quote A",
      },
      {
        organization: "Organization B",
        sourceTitle: "Source B",
        sourceUrl: "https://example.test/b",
        date: "2026-01-02",
        situation: "Situation B",
        decision: "Decision B",
        reason: "Reason B",
        criteria: ["shared"],
        quote: "Quote B",
      },
      {
        organization: "Organization C",
        sourceTitle: "Source C",
        sourceUrl: "https://example.test/c",
        date: "2026-01-03",
        situation: "Situation C",
        decision: "Decision C",
        reason: "Reason C",
        criteria: ["third-only"],
        quote: "Quote C",
      },
    ];
    const database = await createProvisionedDatabase("tenant-a", seed);
    const seedIds = seedRecordIds("tenant-a", seed);
    database.exec(`
      INSERT INTO document (id, tenant_id, title, kind, status) VALUES ('document-recorded', 'tenant-a', 'Recorded', 'file', 'registered');
      INSERT INTO uploaded_file (document_id, bytes) VALUES ('document-recorded', X'01');
      INSERT INTO judgment_criterion (id, tenant_id, name) VALUES ('criterion-recorded', 'tenant-a', 'recorded');
      INSERT INTO organization (id, tenant_id, name) VALUES ('org-tenant-a-recorded', 'tenant-a', 'Recorded Organization');
      INSERT INTO decider (id, tenant_id, organization_id, name) VALUES ('decider-recorded', 'tenant-a', 'org-tenant-a-recorded', 'Recorded Decider');
      INSERT INTO judgment_case (id, tenant_id, document_id, article_title, situation, decision, reason, quote, status) VALUES ('case-recorded', 'tenant-a', 'document-recorded', '', 'Recorded situation', 'Recorded decision', 'Recorded reason', 'Recorded quote', 'recorded');
      INSERT INTO judgment_case_decider (judgment_case_id, decider_id) VALUES ('case-recorded', 'decider-recorded');
      INSERT INTO judgment_case_criterion (judgment_case_id, criterion_id) VALUES ('case-recorded', 'criterion-recorded');
      INSERT INTO consultation (id, tenant_id, situation, recorded_judgment_case_id) VALUES ('consultation-with-attachment', 'tenant-a', 'Recorded consultation', 'case-recorded');
      INSERT INTO consultation_judgment_case (consultation_id, judgment_case_id, rank) VALUES ('consultation-with-attachment', 'case-recorded', 1);
      INSERT INTO consultation_attachment (id, tenant_id, consultation_id, judgment_case_id, kind, file_name, media_type, byte_size, storage_key) VALUES ('attachment-recorded', 'tenant-a', 'consultation-with-attachment', 'case-recorded', 'file', 'recorded.txt', 'text/plain', 1, 'attachment-recorded');
      INSERT INTO consultation (id, tenant_id, situation, recorded_judgment_case_id) VALUES ('consultation-recorded-case', 'tenant-a', 'Recorded case only', 'case-recorded');
    `);

    expect(
      database.prepare(buildDocumentIdsQuery("tenant-a", seedIds)).all(),
    ).toEqual([{ id: "document-recorded" }]);
    for (const statement of buildRecordTeardownSql("tenant-a", seedIds)
      .split(";")
      .map((value) => value.trim())
      .filter(Boolean))
      database.exec(statement);

    const recordedCounts = [
      ["consultation", "tenant_id='tenant-a'"],
      ["consultation_judgment_case", "1=1"],
      ["consultation_attachment", "tenant_id='tenant-a'"],
      ["uploaded_file", "document_id='document-recorded'"],
      ["document", "id='document-recorded'"],
      ["judgment_case", "id='case-recorded'"],
      ["judgment_case_decider", "judgment_case_id='case-recorded'"],
      ["judgment_case_criterion", "judgment_case_id='case-recorded'"],
      ["judgment_criterion", "id='criterion-recorded'"],
      ["decider", "id='decider-recorded'"],
    ];
    for (const [table, where] of recordedCounts)
      expect(
        database
          .prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE ${where}`)
          .get(),
      ).toEqual({ count: 0 });

    expect(
      database
        .prepare(
          "SELECT id FROM judgment_case WHERE tenant_id='tenant-a' ORDER BY id",
        )
        .all(),
    ).toEqual(seedIds.judgmentCaseIds.map((id) => ({ id })));
    expect(
      database
        .prepare(
          "SELECT id FROM judgment_criterion WHERE tenant_id='tenant-a' ORDER BY id",
        )
        .all(),
    ).toEqual(
      seedIds.criterionIds
        .map((id) => ({ id }))
        .sort((left, right) => left.id.localeCompare(right.id)),
    );
    expect(
      database
        .prepare(
          "SELECT id FROM decider WHERE tenant_id='tenant-a' ORDER BY id",
        )
        .all(),
    ).toEqual(seedIds.deciderIds.map((id) => ({ id })));
    expect(
      database
        .prepare(
          "SELECT id FROM document WHERE tenant_id='tenant-a' ORDER BY id",
        )
        .all(),
    ).toEqual(seedIds.documentIds.map((id) => ({ id })));
    expect(
      database
        .prepare("SELECT COUNT(*) AS count FROM judgment_case_decider")
        .get(),
    ).toEqual({ count: 3 });
    expect(
      database
        .prepare("SELECT COUNT(*) AS count FROM judgment_case_criterion")
        .get(),
    ).toEqual({ count: 3 });
    expect(database.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    database.close();
  });

  it("removes extraction organizations and their links while preserving kept organizations", async () => {
    const seed: SeedJudgmentCaseFile[] = [
      {
        organization: "Seed Organization",
        sourceTitle: "Seed Source",
        sourceUrl: "https://example.test/seed",
        date: "2026-01-01",
        situation: "Seed situation",
        decision: "Seed decision",
        reason: "Seed reason",
        criteria: ["seed criterion"],
        quote: "Seed quote",
      },
    ];
    const database = await createProvisionedDatabase(
      "tenant-a",
      seed,
      "Test Org",
    );
    const extractionUuid = "11111111-1111-4111-8111-111111111111";
    const extractionOrganizationId = `org-${extractionUuid}`;
    const extractionDeciderId = `decider-${extractionUuid}`;
    database.exec(`
      INSERT INTO document (id, tenant_id, title, kind, status) VALUES ('document-extraction', 'tenant-a', 'Extraction', 'url', 'extracted');
      INSERT INTO organization (id, tenant_id, name) VALUES ('${extractionOrganizationId}', 'tenant-a', 'Extraction Organization');
      INSERT INTO decider (id, tenant_id, organization_id, name) VALUES ('${extractionDeciderId}', 'tenant-a', '${extractionOrganizationId}', 'Extraction Decider');
      INSERT INTO judgment_case (id, tenant_id, document_id, article_title, situation, decision, reason, quote, status) VALUES ('case-extraction', 'tenant-a', 'document-extraction', '', 'Extraction situation', 'Extraction decision', 'Extraction reason', 'Extraction quote', 'extracted');
      INSERT INTO judgment_case_decider (judgment_case_id, decider_id) VALUES ('case-extraction', '${extractionDeciderId}');
      INSERT INTO user_organization (user_id, organization_id) VALUES ('user-owner-tenant-a', '${extractionOrganizationId}'), ('user-member', '${extractionOrganizationId}');
      INSERT INTO user_viewable_organization (user_id, organization_id) VALUES ('user-owner-tenant-a', '${extractionOrganizationId}'), ('user-member', '${extractionOrganizationId}');
    `);

    const seedIds = seedRecordIds("tenant-a", seed, "Test Org");
    for (const statement of buildRecordTeardownSql("tenant-a", seedIds)
      .split(";")
      .map((value) => value.trim())
      .filter(Boolean))
      database.exec(statement);

    expect(
      database
        .prepare("SELECT COUNT(*) AS count FROM organization WHERE id=?")
        .get(extractionOrganizationId),
    ).toEqual({ count: 0 });
    expect(
      database
        .prepare("SELECT COUNT(*) AS count FROM decider WHERE id=?")
        .get(extractionDeciderId),
    ).toEqual({ count: 0 });
    expect(
      database
        .prepare("SELECT COUNT(*) AS count FROM judgment_case WHERE id=?")
        .get("case-extraction"),
    ).toEqual({ count: 0 });
    for (const table of ["user_organization", "user_viewable_organization"])
      expect(
        database
          .prepare(
            `SELECT COUNT(*) AS count FROM ${table} WHERE organization_id=?`,
          )
          .get(extractionOrganizationId),
      ).toEqual({ count: 0 });
    expect(
      database
        .prepare("SELECT id FROM organization WHERE tenant_id=? ORDER BY id")
        .all("tenant-a"),
    ).toEqual(
      seedIds.organizationIds
        .map((id) => ({ id }))
        .sort((left, right) => left.id.localeCompare(right.id)),
    );
    expect(
      database
        .prepare(
          "SELECT user_id, organization_id FROM user_organization WHERE organization_id=? ORDER BY user_id",
        )
        .all("org-tenant-a-Test Org"),
    ).toHaveLength(3);
    expect(
      database
        .prepare(
          "SELECT user_id, organization_id FROM user_viewable_organization WHERE organization_id=? ORDER BY user_id",
        )
        .all("org-tenant-a-Test Org"),
    ).toHaveLength(3);
    expect(
      database
        .prepare(
          "SELECT user_id, organization_id FROM user_viewable_organization WHERE organization_id=?",
        )
        .all("org-tenant-a-Seed Organization"),
    ).toEqual([
      {
        user_id: "user-owner-tenant-a",
        organization_id: "org-tenant-a-Seed Organization",
      },
      {
        user_id: "user-member",
        organization_id: "org-tenant-a-Seed Organization",
      },
    ]);
    expect(database.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    database.close();
  });

  it("removes an organization the Owner created through the API together with its links and recorded judgments", async () => {
    const seed: SeedJudgmentCaseFile[] = [
      {
        organization: "Seed Organization",
        sourceTitle: "Seed Source",
        sourceUrl: "https://example.test/seed",
        date: "2026-01-01",
        situation: "Seed situation",
        decision: "Seed decision",
        reason: "Seed reason",
        criteria: ["seed criterion"],
        quote: "Seed quote",
      },
    ];
    const database = await createProvisionedDatabase(
      "tenant-a",
      seed,
      "Test Org",
    );
    const ownerOrganizationId = "org-22222222-2222-4222-8222-222222222222";
    database.exec(`
      INSERT INTO organization (id, tenant_id, name) VALUES ('${ownerOrganizationId}', 'tenant-a', 'Owner Organization');
      INSERT INTO decider (id, tenant_id, organization_id, name) VALUES ('decider-owner', 'tenant-a', '${ownerOrganizationId}', 'Owner Decider');
      INSERT INTO judgment_case (id, tenant_id, document_id, article_title, situation, decision, reason, quote, status) VALUES ('case-owner', 'tenant-a', NULL, '', 'Owner situation', 'Owner decision', 'Owner reason', '', 'extracted');
      INSERT INTO judgment_case_decider (judgment_case_id, decider_id) VALUES ('case-owner', 'decider-owner');
      INSERT INTO user_organization (user_id, organization_id) VALUES ('user-owner-tenant-a', '${ownerOrganizationId}');
      INSERT INTO user_viewable_organization (user_id, organization_id) VALUES ('user-owner-tenant-a', '${ownerOrganizationId}');
    `);

    const seedIds = seedRecordIds("tenant-a", seed, "Test Org");
    for (const statement of buildRecordTeardownSql("tenant-a", seedIds)
      .split(";")
      .map((value) => value.trim())
      .filter(Boolean))
      database.exec(statement);

    expect(
      database
        .prepare("SELECT COUNT(*) AS count FROM judgment_case WHERE id=?")
        .get("case-owner"),
    ).toEqual({ count: 0 });
    expect(
      database
        .prepare("SELECT COUNT(*) AS count FROM organization WHERE id=?")
        .get(ownerOrganizationId),
    ).toEqual({ count: 0 });
    for (const table of ["user_organization", "user_viewable_organization"])
      expect(
        database
          .prepare(
            `SELECT COUNT(*) AS count FROM ${table} WHERE organization_id=?`,
          )
          .get(ownerOrganizationId),
      ).toEqual({ count: 0 });
    expect(database.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    database.close();
  });

  it("removes an organization that no judgment names, such as one created on screen or by CSV import", async () => {
    const seed: SeedJudgmentCaseFile[] = [
      {
        organization: "Seed Organization",
        sourceTitle: "Seed Source",
        sourceUrl: "https://example.test/seed",
        date: "2026-01-01",
        situation: "Seed situation",
        decision: "Seed decision",
        reason: "Seed reason",
        criteria: ["seed criterion"],
        quote: "Seed quote",
      },
    ];
    const database = await createProvisionedDatabase(
      "tenant-a",
      seed,
      "Test Org",
    );
    const screenOrganizationId = "org-33333333-3333-4333-8333-333333333333";
    database.exec(`
      INSERT INTO organization (id, tenant_id, name) VALUES ('${screenOrganizationId}', 'tenant-a', 'Screen Organization');
      INSERT INTO user_organization (user_id, organization_id) VALUES ('user-owner-tenant-a', '${screenOrganizationId}');
      INSERT INTO user_viewable_organization (user_id, organization_id) VALUES ('user-owner-tenant-a', '${screenOrganizationId}');
      INSERT INTO user_organization (user_id, organization_id) VALUES ('user-superAdmin', '${screenOrganizationId}');
    `);

    const seedIds = seedRecordIds("tenant-a", seed, "Test Org");
    for (const statement of buildRecordTeardownSql("tenant-a", seedIds)
      .split(";")
      .map((value) => value.trim())
      .filter(Boolean))
      database.exec(statement);

    expect(
      database
        .prepare("SELECT COUNT(*) AS count FROM organization WHERE id=?")
        .get(screenOrganizationId),
    ).toEqual({ count: 0 });
    for (const table of ["user_organization", "user_viewable_organization"])
      expect(
        database
          .prepare(
            `SELECT COUNT(*) AS count FROM ${table} WHERE organization_id=?`,
          )
          .get(screenOrganizationId),
      ).toEqual({ count: 0 });
    expect(
      database
        .prepare("SELECT id FROM organization WHERE tenant_id=? ORDER BY id")
        .all("tenant-a"),
    ).toEqual(
      seedIds.organizationIds
        .map((id) => ({ id }))
        .sort((left, right) => left.id.localeCompare(right.id)),
    );
    expect(
      database
        .prepare(
          "SELECT organization_id FROM user_organization WHERE user_id='user-superAdmin' ORDER BY organization_id",
        )
        .all(),
    ).toEqual([{ organization_id: "org-tenant-a-Test Org" }]);
    expect(database.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    database.close();
  });

  it("removes a non-seed decider linked to a seed judgment so no decider points at a removed organization", async () => {
    const seed: SeedJudgmentCaseFile[] = [
      {
        organization: "Seed Organization",
        sourceTitle: "Seed Source",
        sourceUrl: "https://example.test/seed",
        date: "2026-01-01",
        situation: "Seed situation",
        decision: "Seed decision",
        reason: "Seed reason",
        criteria: ["seed criterion"],
        quote: "Seed quote",
      },
    ];
    const database = await createProvisionedDatabase(
      "tenant-a",
      seed,
      "Test Org",
    );
    const extraOrganizationId = "org-44444444-4444-4444-8444-444444444444";
    database.exec(`
      INSERT INTO organization (id, tenant_id, name) VALUES ('${extraOrganizationId}', 'tenant-a', 'Extra Organization');
      INSERT INTO decider (id, tenant_id, organization_id, name) VALUES ('decider-extra', 'tenant-a', '${extraOrganizationId}', 'Extra Decider');
      INSERT INTO judgment_case_decider (judgment_case_id, decider_id) VALUES ('case-1', 'decider-extra');
    `);

    const seedIds = seedRecordIds("tenant-a", seed, "Test Org");
    for (const statement of buildRecordTeardownSql("tenant-a", seedIds)
      .split(";")
      .map((value) => value.trim())
      .filter(Boolean))
      database.exec(statement);

    expect(
      database
        .prepare("SELECT COUNT(*) AS count FROM decider WHERE id=?")
        .get("decider-extra"),
    ).toEqual({ count: 0 });
    expect(
      database
        .prepare(
          "SELECT COUNT(*) AS count FROM judgment_case_decider WHERE decider_id=?",
        )
        .get("decider-extra"),
    ).toEqual({ count: 0 });
    expect(
      database
        .prepare("SELECT COUNT(*) AS count FROM organization WHERE id=?")
        .get(extraOrganizationId),
    ).toEqual({ count: 0 });
    expect(database.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    database.close();
  });
});

describe("access teardown SQL", () => {
  const tenantId = "sample";
  const organizationName = "Example Organization";
  const organizationId = `org-${tenantId}-${organizationName}`;
  const addedOrganizationId = "org-added";
  const userIds = ["user-superAdmin", `user-owner-${tenantId}`, "user-member"];
  const tables = [
    "user_account",
    "role",
    "user_role",
    "user_organization",
    "user_viewable_organization",
    "session",
    "organization",
  ];
  const snapshot = (database: DatabaseSync) =>
    Object.fromEntries(
      tables.map((table) => [
        table,
        database.prepare(`SELECT * FROM ${table} ORDER BY 1, 2`).all(),
      ]),
    );
  const execute = (database: DatabaseSync, sql: string) => {
    for (const statement of sql
      .split(";")
      .map((value) => value.trim())
      .filter(Boolean)) {
      database.exec(statement);
    }
  };
  const addAccessChanges = (database: DatabaseSync) => {
    database.exec(`
      INSERT INTO user_account (id, tenant_id, email, name, password_hash, status) VALUES ('user-added', 'sample', 'added@example.test', 'Added', 'hash', 'active');
      INSERT INTO role (id, tenant_id, name, kind, permissions) VALUES ('role-added', 'sample', 'Added', 'custom', '[]');
      INSERT INTO user_role (user_id, role_id) VALUES ('user-added', 'role-added');
      INSERT INTO organization (id, tenant_id, name) VALUES ('org-added', 'sample', 'Added Organization');
      INSERT INTO user_organization (user_id, organization_id) VALUES ('user-added', 'org-added'), ('user-member', 'org-added'), ('user-superAdmin', 'org-added');
      INSERT INTO user_viewable_organization (user_id, organization_id) VALUES ('user-added', 'org-added'), ('user-member', 'org-added'), ('user-superAdmin', 'org-added');
      INSERT INTO session (token_hash, user_id, tenant_id, expires_at) VALUES ('session-admin', 'user-superAdmin', 'sample', '2030-01-01'), ('session-owner', 'user-owner-sample', 'sample', '2030-01-01'), ('session-member', 'user-member', 'sample', '2030-01-01'), ('session-added', 'user-added', 'sample', '2030-01-01');
    `);
  };
  const teardown = (database: DatabaseSync) => {
    execute(
      database,
      buildRecordTeardownSql(
        tenantId,
        seedRecordIds(tenantId, [], organizationName),
      ),
    );
    execute(database, buildAccessTeardownSql(tenantId));
  };

  it("restores the provisioned state after records and access teardown", async () => {
    const database = await createProvisionedDatabase(
      tenantId,
      [],
      organizationName,
    );
    const provisioned = snapshot(database);
    addAccessChanges(database);
    teardown(database);
    expect(snapshot(database)).toEqual(provisioned);
    expect(
      database.prepare("SELECT COUNT(*) AS count FROM session").get(),
    ).toEqual({ count: 0 });
    database.close();
  });

  it("preserves SuperAdmin links to the provisioned organization and removes added links", async () => {
    const database = await createProvisionedDatabase(
      tenantId,
      [],
      organizationName,
    );
    addAccessChanges(database);
    teardown(database);
    for (const table of ["user_organization", "user_viewable_organization"]) {
      expect(
        database
          .prepare(
            `SELECT organization_id FROM ${table} WHERE user_id = ? ORDER BY organization_id`,
          )
          .all("user-superAdmin"),
      ).toEqual([{ organization_id: organizationId }]);
      expect(
        database
          .prepare(
            `SELECT * FROM ${table} WHERE user_id = ? AND organization_id = ?`,
          )
          .all("user-superAdmin", addedOrganizationId),
      ).toEqual([]);
    }
    database.close();
  });

  it("keeps a role the Owner assigned to a provisioned user and removes links of added users", async () => {
    const database = await createProvisionedDatabase(
      tenantId,
      [],
      organizationName,
    );
    const roleRows = database.prepare(
      "SELECT role_id FROM user_role WHERE user_id = ? ORDER BY role_id",
    );
    const provisionedMemberRoles = roleRows.all("user-member");
    addAccessChanges(database);
    database.exec(
      "INSERT INTO user_role (user_id, role_id) VALUES ('user-member', 'role-added');",
    );
    teardown(database);
    expect(roleRows.all("user-member")).toEqual(
      [...provisionedMemberRoles, { role_id: "role-added" }].sort(
        (left, right) => left.role_id.localeCompare(right.role_id),
      ),
    );
    expect(roleRows.all("user-added")).toEqual([]);
    expect(
      database.prepare("SELECT id FROM role WHERE id = 'role-added'").all(),
    ).toEqual([{ id: "role-added" }]);
    database.close();
  });

  it("preserves provisioned users and roles without an organization name", async () => {
    const database = await createProvisionedDatabase(tenantId, []);
    const provisioned = snapshot(database);
    database.exec(`
      INSERT INTO user_account (id, tenant_id, email, name, password_hash, status) VALUES ('user-added', 'sample', 'added@example.test', 'Added', 'hash', 'active');
      INSERT INTO role (id, tenant_id, name, kind, permissions) VALUES ('role-added', 'sample', 'Added', 'custom', '[]');
      INSERT INTO user_role (user_id, role_id) VALUES ('user-added', 'role-added');
      INSERT INTO session (token_hash, user_id, tenant_id, expires_at) VALUES ('session-added', 'user-added', 'sample', '2030-01-01');
    `);
    execute(database, buildAccessTeardownSql(tenantId));
    expect(snapshot(database)).toEqual(provisioned);
    expect(
      database.prepare("SELECT id FROM user_account ORDER BY id").all(),
    ).toEqual(
      userIds
        .map((id) => ({ id }))
        .sort((left, right) => left.id.localeCompare(right.id)),
    );
    expect(database.prepare("SELECT id FROM role ORDER BY id").all()).toEqual(
      ["role-superAdmin", "role-owner-sample", "role-member-sample"]
        .map((id) => ({ id }))
        .sort((left, right) => left.id.localeCompare(right.id)),
    );
    database.close();
  });
});

describe("access teardown keeps other tenants", () => {
  it("preserves other tenant rows while restoring sample access", async () => {
    const organizationName = "Example Organization";
    const database = await createProvisionedDatabase(
      "sample",
      [],
      organizationName,
    );
    database.exec(`
      INSERT INTO tenant (id, name) VALUES ('other', 'Other');
      INSERT INTO organization (id, tenant_id, name) VALUES ('org-other', 'other', 'Other Organization');
      INSERT INTO user_account (id, tenant_id, email, name, password_hash, status) VALUES ('user-other-owner', 'other', 'other@example.test', 'Other Owner', 'hash', 'active');
      INSERT INTO role (id, tenant_id, name, kind, permissions) VALUES ('role-other-owner', 'other', 'Other Owner', 'custom', '[]');
      INSERT INTO user_role (user_id, role_id) VALUES ('user-other-owner', 'role-other-owner');
      INSERT INTO user_organization (user_id, organization_id) VALUES ('user-other-owner', 'org-other');
      INSERT INTO user_viewable_organization (user_id, organization_id) VALUES ('user-other-owner', 'org-other');
      INSERT INTO session (token_hash, user_id, tenant_id, expires_at) VALUES ('session-other', 'user-other-owner', 'other', '2030-01-01');
    `);
    const tables = [
      "tenant",
      "organization",
      "user_account",
      "role",
      "user_role",
      "user_organization",
      "user_viewable_organization",
      "session",
    ];
    const snapshot = () =>
      Object.fromEntries(
        tables.map((table) => [
          table,
          database.prepare(`SELECT * FROM ${table} ORDER BY 1, 2`).all(),
        ]),
      );
    const otherQueries = [
      "SELECT * FROM tenant WHERE id = 'other'",
      "SELECT * FROM organization WHERE id = 'org-other'",
      "SELECT * FROM user_account WHERE id = 'user-other-owner'",
      "SELECT * FROM role WHERE id = 'role-other-owner'",
      "SELECT * FROM user_role WHERE user_id = 'user-other-owner'",
      "SELECT * FROM user_organization WHERE user_id = 'user-other-owner'",
      "SELECT * FROM user_viewable_organization WHERE user_id = 'user-other-owner'",
      "SELECT * FROM session WHERE user_id = 'user-other-owner'",
    ];
    const provisioned = snapshot();
    const otherRows = otherQueries.map((query) =>
      database.prepare(query).all(),
    );
    database.exec(`
      INSERT INTO user_account (id, tenant_id, email, name, password_hash, status) VALUES ('user-added', 'sample', 'added@example.test', 'Added', 'hash', 'active');
      INSERT INTO role (id, tenant_id, name, kind, permissions) VALUES ('role-added', 'sample', 'Added', 'custom', '[]');
      INSERT INTO user_role (user_id, role_id) VALUES ('user-added', 'role-added');
      INSERT INTO session (token_hash, user_id, tenant_id, expires_at) VALUES ('session-added', 'user-added', 'sample', '2030-01-01');
    `);
    for (const sql of [
      buildRecordTeardownSql(
        "sample",
        seedRecordIds("sample", [], organizationName),
      ),
      buildAccessTeardownSql("sample"),
    ]) {
      for (const statement of sql
        .split(";")
        .map((value) => value.trim())
        .filter(Boolean)) {
        database.exec(statement);
      }
    }
    for (const [index, query] of otherQueries.entries()) {
      expect.soft(database.prepare(query).all()).toEqual(otherRows[index]);
    }
    for (const query of [
      "SELECT * FROM user_account WHERE id = 'user-added'",
      "SELECT * FROM role WHERE id = 'role-added'",
      "SELECT * FROM user_role WHERE user_id = 'user-added'",
      "SELECT * FROM session WHERE user_id = 'user-added'",
    ]) {
      expect.soft(database.prepare(query).all()).toEqual([]);
    }
    expect(snapshot()).toEqual(provisioned);
    database.close();
  });
});

describe("access teardown statements", () => {
  const splitStatements = (sql: string) =>
    sql
      .split(";")
      .map((value) => value.trim())
      .filter(Boolean);

  it("keeps SuperAdmin links to another tenant's organization", async () => {
    const database = await createProvisionedDatabase(
      "sample",
      [],
      "Example Organization",
    );
    database.exec(`
      INSERT INTO tenant (id, name) VALUES ('other', 'Other');
      INSERT INTO organization (id, tenant_id, name) VALUES ('org-other', 'other', 'Other Organization');
      INSERT INTO user_organization (user_id, organization_id) VALUES ('user-superAdmin', 'org-other');
      INSERT INTO user_viewable_organization (user_id, organization_id) VALUES ('user-superAdmin', 'org-other');
    `);
    for (const statement of [
      ...splitStatements(
        buildRecordTeardownSql(
          "sample",
          seedRecordIds("sample", [], "Example Organization"),
        ),
      ),
      ...splitStatements(buildAccessTeardownSql("sample")),
    ]) {
      database.exec(statement);
    }
    expect(
      database
        .prepare(
          "SELECT organization_id FROM user_organization WHERE user_id = 'user-superAdmin' AND organization_id = 'org-other'",
        )
        .all(),
    ).toEqual([{ organization_id: "org-other" }]);
    expect(
      database
        .prepare(
          "SELECT organization_id FROM user_viewable_organization WHERE user_id = 'user-superAdmin' AND organization_id = 'org-other'",
        )
        .all(),
    ).toEqual([{ organization_id: "org-other" }]);
    database.close();
  });

  it("counts each access statement as the rows its execution removes", async () => {
    const database = await createProvisionedDatabase(
      "sample",
      [],
      "Example Organization",
    );
    database.exec(`
      INSERT INTO user_account (id, tenant_id, email, name, password_hash, status) VALUES ('user-added', 'sample', 'added@example.test', 'Added', 'hash', 'active');
      INSERT INTO role (id, tenant_id, name, kind, permissions) VALUES ('role-added', 'sample', 'Added', 'custom', '[]'), ('role-unused', 'sample', 'Unused', 'custom', '[]');
      INSERT INTO user_role (user_id, role_id) VALUES ('user-added', 'role-added');
      INSERT INTO session (token_hash, user_id, tenant_id, expires_at) VALUES ('session-added', 'user-added', 'sample', '2030-01-01');
    `);
    const statements = splitStatements(buildAccessTeardownSql("sample"));
    const counted = statements.map((statement) => {
      const match = /^DELETE FROM (\w+)(.*)$/s.exec(statement);
      if (!match) throw new Error("Invalid teardown statement");
      return (
        database
          .prepare(`SELECT COUNT(*) AS count FROM ${match[1]}${match[2]}`)
          .get() as { count: number }
      ).count;
    });
    const deleted = statements.map((statement) =>
      Number(database.prepare(statement).run().changes),
    );
    expect(deleted).toEqual(counted);
    expect(deleted.at(-1)).toBe(2);
    database.close();
  });
});

describe("teardown dry-run counts", () => {
  it("counts each table's distinct rows that the executed teardown removes", async () => {
    const database = await createProvisionedDatabase(
      "sample",
      [],
      "Example Organization",
    );
    database.exec(`
      INSERT INTO user_account (id, tenant_id, email, name, password_hash, status) VALUES ('user-later', 'sample', 'later@example.test', 'Later User', 'later-hash', 'active');
      INSERT INTO role (id, tenant_id, name, kind, permissions) VALUES ('role-later-used', 'sample', 'Later Used', 'custom', '[]'), ('role-later-unused', 'sample', 'Later Unused', 'custom', '[]'), ('role-later-only', 'sample', 'Later Only', 'custom', '[]');
      INSERT INTO user_role (user_id, role_id) VALUES ('user-owner-sample', 'role-later-used'), ('user-later', 'role-member-sample'), ('user-later', 'role-later-only');
      INSERT INTO organization (id, tenant_id, name) VALUES ('org-later', 'sample', 'Later Organization');
      INSERT INTO user_organization (user_id, organization_id) VALUES ('user-owner-sample', 'org-later'), ('user-later', 'org-later'), ('user-superAdmin', 'org-later');
      INSERT INTO user_viewable_organization (user_id, organization_id) VALUES ('user-owner-sample', 'org-later'), ('user-later', 'org-later');
      INSERT INTO session (token_hash, user_id, tenant_id, expires_at) VALUES ('hash-owner', 'user-owner-sample', 'sample', '2099-01-01'), ('hash-later', 'user-later', 'sample', '2099-01-01');
      INSERT INTO consultation (id, tenant_id, situation) VALUES ('consult-later', 'sample', 'meeting situation');
      INSERT INTO consultation_attachment (id, tenant_id, consultation_id, judgment_case_id, kind, file_name, media_type, byte_size, storage_key) VALUES ('att-later', 'sample', 'consult-later', NULL, 'pdf', 'later.txt', 'text/plain', 4, 'attachments/later.txt');
      INSERT INTO document (id, tenant_id, issue_number, title, url, page_count) VALUES ('doc-later', 'sample', NULL, 'Later document', NULL, NULL);
      INSERT INTO judgment_criterion (id, tenant_id, name) VALUES ('criterion-later-only', 'sample', 'Later only');
      INSERT INTO judgment_case (id, tenant_id, document_id, issue_number, article_title, pdf_page, printed_page, decided_on, situation, decision, reason, quote) VALUES ('case-later', 'sample', NULL, NULL, 'Later article', NULL, NULL, NULL, 'situation', 'decision', 'reason', 'quote');
      INSERT INTO judgment_case_criterion (judgment_case_id, criterion_id) VALUES ('case-later', 'criterion-later-only');
    `);
    const sql = `${buildRecordTeardownSql("sample", seedRecordIds("sample", [], "Example Organization"))}\n${buildAccessTeardownSql("sample")}`;
    const counted = buildTeardownCountQueries(sql).map(({ table, query }) => ({
      table,
      count: (database.prepare(query).get() as { count: number }).count,
    }));
    const removed = new Map<string, number>();
    for (const statement of sql
      .split(";")
      .map((value) => value.trim())
      .filter(Boolean)) {
      const table = /^DELETE FROM (\w+)/.exec(statement)?.[1] as string;
      removed.set(
        table,
        (removed.get(table) ?? 0) +
          Number(database.prepare(statement).run().changes),
      );
    }
    expect(counted.map(({ table, count }) => ({ table, count }))).toEqual(
      [...removed].map(([table, count]) => ({ table, count })),
    );
    database.close();
  });
});

describe("teardown of criteria linked to seeded judgment cases", () => {
  it("removes a criterion added after provisioning even when a seeded judgment case links to it", async () => {
    const seed = JSON.parse(
      await readFile(`${projectRoot}/data/seed/judgment-cases.json`, "utf8"),
    ) as SeedJudgmentCaseFile[];
    const database = await createProvisionedDatabase(
      "sample",
      undefined,
      "Example Organization",
    );
    const seededCaseId = seedRecordIds("sample", seed, "Example Organization")
      .judgmentCaseIds[0] as string;
    database.exec(`
      INSERT INTO judgment_criterion (id, tenant_id, name) VALUES ('criterion-interview', 'sample', 'Interview criterion');
      INSERT INTO judgment_case_criterion (judgment_case_id, criterion_id) VALUES ('${seededCaseId}', 'criterion-interview');
    `);
    const sql = `${buildRecordTeardownSql("sample", seedRecordIds("sample", seed, "Example Organization"))}\n${buildAccessTeardownSql("sample")}`;
    const counted = buildTeardownCountQueries(sql).map(({ table, query }) => ({
      table,
      count: (database.prepare(query).get() as { count: number }).count,
    }));
    const removed = new Map<string, number>();
    for (const statement of sql
      .split(";")
      .map((value) => value.trim())
      .filter(Boolean)) {
      const table = /^DELETE FROM (\w+)/.exec(statement)?.[1] as string;
      removed.set(
        table,
        (removed.get(table) ?? 0) +
          Number(database.prepare(statement).run().changes),
      );
    }
    expect(counted).toEqual(
      [...removed].map(([table, count]) => ({ table, count })),
    );
    expect(
      (
        database
          .prepare(
            "SELECT COUNT(*) AS count FROM judgment_criterion WHERE id = 'criterion-interview'",
          )
          .get() as { count: number }
      ).count,
    ).toBe(0);
    database.close();
  });
});
