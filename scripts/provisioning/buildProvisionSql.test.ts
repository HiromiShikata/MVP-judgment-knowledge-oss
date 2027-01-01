import { describe, expect, it } from "vitest";
import { Pbkdf2PasswordHasher } from "../../src/adapter/security/Pbkdf2PasswordHasher";
import type { SeedJudgmentCaseFile } from "../../src/domain/seed/SeedJudgmentCaseFile";
import { buildProvisionSql } from "./buildProvisionSql";
import { decideProvisionAction } from "./decideProvisionAction";

const seedJudgmentCases: SeedJudgmentCaseFile[] = Array.from(
  { length: 24 },
  (_, index) => ({
    organization: index < 12 ? "example-org-a" : "example-org-b",
    sourceTitle: `Example source ${index}`,
    sourceUrl: `https://example.test/source/${index}`,
    date: "2026-01-01",
    situation: "Example situation",
    decision: "Example decision",
    reason: "Example reason",
    criteria: ["Example criterion"],
    quote: "Example quote",
  }),
);

const provisionInput = {
  tenantId: "sample",
  tenantName: "Example tenant",
  superAdmin: {
    email: "admin@example.test",
    name: "Example Admin",
    password: "super-secret-password",
  },
  owner: {
    email: "owner@example.test",
    name: "Example Owner",
    password: "owner-secret-password",
  },
  member: {
    email: "member@example.test",
    name: "Example Member",
    password: "member-secret-password",
  },
};

describe("buildProvisionSql", () => {
  it("executes bootstrap data generation and emits safe INSERT SQL", async () => {
    const passwordHasher = new Pbkdf2PasswordHasher(1000);
    const sql = await buildProvisionSql(
      provisionInput,
      seedJudgmentCases,
      passwordHasher,
    );
    const insertStatements = sql
      .split(";")
      .filter((statement) => /^\s*INSERT\s+INTO/i.test(statement));

    expect(sql).not.toContain(provisionInput.superAdmin.password);
    expect(sql).not.toContain(provisionInput.owner.password);
    expect(sql).not.toContain(provisionInput.member.password);
    const memberInsert = insertStatements.find((statement) =>
      statement.includes("member@example.test"),
    );
    const passwordHash = memberInsert?.match(/,'([^']+)','active'/)?.[1];
    expect(passwordHash).toMatch(
      /^[A-Za-z0-9+/]+={0,2}\.[A-Za-z0-9+/]+={0,2}$/,
    );
    await expect(
      passwordHasher.verify(provisionInput.member.password, passwordHash ?? ""),
    ).resolves.toBe(true);
    expect(seedJudgmentCases).toHaveLength(24);
    const judgmentCaseInserts = insertStatements.filter((statement) =>
      /INSERT\s+INTO\s+judgment_case\b/i.test(statement),
    );
    expect(judgmentCaseInserts).toHaveLength(seedJudgmentCases.length);
    expect(judgmentCaseInserts).toHaveLength(24);

    const memberRole = insertStatements.find((statement) =>
      statement.includes("role-member-sample"),
    );
    expect(memberRole).toContain(
      '["viewJudgmentCases","viewJudgmentCriteria","consult","recordJudgment"]',
    );
  });

  it("recognizes the generated full state as already provisioned", () => {
    const action = decideProvisionAction(
      {
        tenantRows: 1,
        userRows: 3,
        judgmentCaseRows: 24,
        matchesExpectedTenant: true,
        matchesExpectedSuperAdmin: true,
        matchesExpectedOwner: true,
        matchesExpectedMember: true,
        judgmentCaseCount: 24,
      },
      seedJudgmentCases.length,
    );

    expect(action).toEqual({ kind: "noop" });
  });
});
