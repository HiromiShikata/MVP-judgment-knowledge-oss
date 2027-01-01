import { describe, expect, it } from "vitest";
import { createInMemoryDependencies } from "../../adapter/repository/createInMemoryDependencies.js";
import type { SeedJudgmentCaseFile } from "../seed/SeedJudgmentCaseFile.js";
import {
  provisionOrganizationId,
  seedCaseId,
  seedCriterionId,
  seedDeciderId,
  seedDocumentId,
} from "../seed/seedRecordIds.js";
import { bootstrapTenant } from "./bootstrapTenant.js";

const seedJudgmentCases: SeedJudgmentCaseFile[] = [
  {
    organization: "sample-schema-generator",
    sourceTitle: "feat: example change",
    sourceUrl: "https://example.com/kakuu-kobo/sample-schema-generator/pull/1",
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
      tenantName: "架空工房株式会社",
      loginMethods: ["password"],
      superAdmin: {
        email: "admin@example.test",
        name: "管理者 架空",
        password: "test-password-123",
      },
      ownerUser: {
        email: "owner@example.test",
        name: "所有者 架空",
        password: "test-password-123",
      },
      seedJudgmentCases,
    });
    const organization =
      await dependencies.organizationRepository.findOrganizationByName(
        "tenant-a",
        "sample-schema-generator",
      );
    const owner =
      await dependencies.userRepository.findUserByEmail("owner@example.test");
    expect(organization).not.toBeNull();
    expect(owner).toMatchObject({
      tenantId: "tenant-a",
      roleIds: ["role-owner-tenant-a"],
      viewableOrganizationIds: [organization?.id],
    });
    const seededCase =
      await dependencies.judgmentCaseRepository.findJudgmentCaseById(
        "tenant-a",
        seedCaseId(0),
        null,
      );
    expect(seededCase).toMatchObject({
      id: seedCaseId(0),
      documentId: seedDocumentId(1),
      criteriaIds: [seedCriterionId("tenant-a", "後方互換性")],
      deciders: [
        {
          id: seedDeciderId(0),
          organizationId: provisionOrganizationId(
            "tenant-a",
            "sample-schema-generator",
          ),
        },
      ],
    });
    expect(
      await dependencies.documentRepository.findDocumentById(
        "tenant-a",
        seedDocumentId(1),
      ),
    ).not.toBeNull();
    expect(
      await dependencies.judgmentCriterionRepository.findJudgmentCriterionById(
        "tenant-a",
        seedCriterionId("tenant-a", "後方互換性"),
      ),
    ).not.toBeNull();
  });

  it("creates no tenant Owner when none is requested", async () => {
    const dependencies = createInMemoryDependencies();
    await bootstrapTenant(dependencies, {
      tenantId: "tenant-b",
      tenantName: "架空工房株式会社",
      loginMethods: ["password"],
      superAdmin: {
        email: "admin@example.test",
        name: "管理者 架空",
        password: "test-password-123",
      },
      seedJudgmentCases,
    });
    expect(
      await dependencies.userRepository.findUserByEmail("owner@example.test"),
    ).toBeNull();
  });

  it("assigns a newly provisioned organization to the SuperAdmin", async () => {
    const dependencies = createInMemoryDependencies();
    const provisionedOrganizationId = provisionOrganizationId(
      "tenant-c",
      "provisioned-organization",
    );

    await bootstrapTenant(dependencies, {
      tenantId: "tenant-c",
      tenantName: "架空工房株式会社",
      loginMethods: ["password"],
      superAdmin: {
        email: "admin-c@example.test",
        name: "管理者 架空",
        password: "test-password-123",
      },
      seedJudgmentCases: [],
      provisionOrganizationName: "provisioned-organization",
    });

    await expect(
      dependencies.organizationRepository.findOrganizationById(
        "tenant-c",
        provisionedOrganizationId,
      ),
    ).resolves.toMatchObject({
      id: provisionedOrganizationId,
      name: "provisioned-organization",
    });
    await expect(
      dependencies.userRepository.findUserById(null, "user-superAdmin"),
    ).resolves.toMatchObject({
      organizationIds: [provisionedOrganizationId],
      viewableOrganizationIds: [provisionedOrganizationId],
    });
  });

  it("assigns an existing organization to the SuperAdmin without duplicating it", async () => {
    const existingOrganizationId = provisionOrganizationId(
      "tenant-d",
      "sample-schema-generator",
    );
    const dependencies = createInMemoryDependencies({
      organizations: [
        {
          id: existingOrganizationId,
          tenantId: "tenant-d",
          name: "sample-schema-generator",
        },
      ],
    });

    await bootstrapTenant(dependencies, {
      tenantId: "tenant-d",
      tenantName: "架空工房株式会社",
      loginMethods: ["password"],
      superAdmin: {
        email: "admin-d@example.test",
        name: "管理者 架空",
        password: "test-password-123",
      },
      seedJudgmentCases: [seedJudgmentCases[0]],
      provisionOrganizationName: "sample-schema-generator",
    });

    await expect(
      dependencies.organizationRepository.listOrganizations({
        tenantId: "tenant-d",
        viewableOrganizationIds: null,
        query: "",
        limit: 10,
        offset: 0,
      }),
    ).resolves.toMatchObject({
      total: 1,
      items: [
        {
          id: existingOrganizationId,
          name: "sample-schema-generator",
        },
      ],
    });
    await expect(
      dependencies.userRepository.findUserById(null, "user-superAdmin"),
    ).resolves.toMatchObject({
      organizationIds: [existingOrganizationId],
    });
  });

  it("adds the provisioned organization to the Owner viewable organizations", async () => {
    const dependencies = createInMemoryDependencies();
    const provisionedOrganizationId = provisionOrganizationId(
      "tenant-e",
      "provisioned-organization",
    );

    await bootstrapTenant(dependencies, {
      tenantId: "tenant-e",
      tenantName: "架空工房株式会社",
      loginMethods: ["password"],
      superAdmin: {
        email: "admin-e@example.test",
        name: "管理者 架空",
        password: "test-password-123",
      },
      ownerUser: {
        email: "owner-e@example.test",
        name: "所有者 架空",
        password: "test-password-123",
      },
      seedJudgmentCases,
      provisionOrganizationName: "provisioned-organization",
    });

    await expect(
      dependencies.userRepository.findUserByEmail("owner-e@example.test"),
    ).resolves.toMatchObject({
      organizationIds: [provisionedOrganizationId],
      viewableOrganizationIds: [
        provisionOrganizationId("tenant-e", "sample-schema-generator"),
        provisionedOrganizationId,
      ],
    });
  });

  it("keeps the SuperAdmin organization assignments empty without provisioning", async () => {
    const dependencies = createInMemoryDependencies();

    await bootstrapTenant(dependencies, {
      tenantId: "tenant-f",
      tenantName: "架空工房株式会社",
      loginMethods: ["password"],
      superAdmin: {
        email: "admin-f@example.test",
        name: "管理者 架空",
        password: "test-password-123",
      },
      seedJudgmentCases: [],
    });

    await expect(
      dependencies.userRepository.findUserById(null, "user-superAdmin"),
    ).resolves.toMatchObject({
      organizationIds: [],
      viewableOrganizationIds: [],
    });
  });
});
