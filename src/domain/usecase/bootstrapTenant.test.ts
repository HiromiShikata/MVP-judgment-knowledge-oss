import { describe, expect, it } from "vitest";
import { createInMemoryDependencies } from "../../adapter/repository/createInMemoryDependencies.js";
import type { SeedJudgmentCaseFile } from "../seed/SeedJudgmentCaseFile.js";
import { bootstrapTenant } from "./bootstrapTenant.js";

const seedJudgmentCases: SeedJudgmentCaseFile[] = [
  {
    organization: "graphql-generator-from-entity-definitions",
    sourceTitle: "feat: example change",
    sourceUrl: "https://example.test/pull/1",
    date: "2026-12-01",
    situation: "入力の形式が変わった。",
    decision: "変換の結果を検証してから出力する。",
    reason: "出力の互換性を保つため。",
    criteria: ["後方互換性"],
    quote: "Output is validated before it is written.",
  },
];

describe("bootstrapTenant owner user", () => {
  it("creates the tenant Owner with the Owner role and every seeded organization viewable", async () => {
    const dependencies = createInMemoryDependencies();
    await bootstrapTenant(dependencies, {
      tenantId: "tenant-a",
      tenantName: "サンプル株式会社",
      loginMethods: ["password"],
      superAdmin: {
        email: "admin@example.test",
        name: "管理者 サンプル",
        password: "test-password-123",
      },
      ownerUser: {
        email: "owner@example.test",
        name: "所有者 サンプル",
        password: "test-password-123",
      },
      seedJudgmentCases,
    });
    const organization =
      await dependencies.organizationRepository.findOrganizationByName(
        "tenant-a",
        "graphql-generator-from-entity-definitions",
      );
    const owner =
      await dependencies.userRepository.findUserByEmail("owner@example.test");
    expect(organization).not.toBeNull();
    expect(owner).toMatchObject({
      tenantId: "tenant-a",
      roleIds: ["role-owner-tenant-a"],
      viewableOrganizationIds: [organization?.id],
    });
  });

  it("creates no tenant Owner when none is requested", async () => {
    const dependencies = createInMemoryDependencies();
    await bootstrapTenant(dependencies, {
      tenantId: "tenant-b",
      tenantName: "サンプル株式会社",
      loginMethods: ["password"],
      superAdmin: {
        email: "admin@example.test",
        name: "管理者 サンプル",
        password: "test-password-123",
      },
      seedJudgmentCases,
    });
    expect(
      await dependencies.userRepository.findUserByEmail("owner@example.test"),
    ).toBeNull();
  });
});
