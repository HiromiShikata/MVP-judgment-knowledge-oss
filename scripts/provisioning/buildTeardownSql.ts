import type { SeedRecordIds } from "../../src/domain/seed/seedRecordIds.js";
import { toSqlLiteral } from "./sqlLiteral.js";

export const buildAttachmentKeysQuery = (tenantId: string): string =>
  `SELECT storage_key FROM consultation_attachment WHERE tenant_id=${toSqlLiteral(tenantId)};`;

export const buildDocumentIdsQuery = (
  tenantId: string,
  seedIds: SeedRecordIds,
): string =>
  `SELECT id FROM document WHERE tenant_id=${toSqlLiteral(tenantId)} AND id NOT IN (${seedIds.documentIds.map(toSqlLiteral).join(",")});`;

export const buildRecordTeardownSql = (
  tenantId: string,
  seedIds: SeedRecordIds,
): string => {
  const tenant = toSqlLiteral(tenantId);
  const seedCaseIds = seedIds.judgmentCaseIds.map(toSqlLiteral).join(",");
  const seedDeciderIds = seedIds.deciderIds.map(toSqlLiteral).join(",");
  const seedCriterionIds = seedIds.criterionIds.map(toSqlLiteral).join(",");
  const seedDocumentIds = seedIds.documentIds.map(toSqlLiteral).join(",");
  const keptOrganizationIds = seedIds.organizationIds
    .map(toSqlLiteral)
    .join(",");
  const recordedJudgmentCase = `SELECT id FROM judgment_case WHERE tenant_id=${tenant} AND id NOT IN (${seedCaseIds})`;
  const recordedDocument = `SELECT id FROM document WHERE tenant_id=${tenant} AND id NOT IN (${seedDocumentIds})`;
  const notSeedOrganization = `SELECT id FROM organization WHERE tenant_id=${tenant} AND id NOT IN (${keptOrganizationIds})`;
  return [
    `DELETE FROM consultation_attachment WHERE tenant_id=${tenant};`,
    `DELETE FROM consultation_judgment_case WHERE consultation_id IN (SELECT id FROM consultation WHERE tenant_id=${tenant});`,
    `DELETE FROM consultation WHERE tenant_id=${tenant};`,
    `DELETE FROM judgment_case_decider WHERE judgment_case_id IN (${recordedJudgmentCase});`,
    `DELETE FROM judgment_case_criterion WHERE judgment_case_id IN (${recordedJudgmentCase});`,
    `DELETE FROM judgment_case WHERE tenant_id=${tenant} AND id NOT IN (${seedCaseIds});`,
    `DELETE FROM judgment_case_decider WHERE decider_id IN (SELECT id FROM decider WHERE tenant_id=${tenant} AND id NOT IN (${seedDeciderIds}));`,
    `DELETE FROM decider WHERE tenant_id=${tenant} AND id NOT IN (${seedDeciderIds});`,
    `DELETE FROM judgment_criterion WHERE tenant_id=${tenant} AND id NOT IN (${seedCriterionIds}) AND id NOT IN (SELECT criterion_id FROM judgment_case_criterion WHERE judgment_case_id IN (${seedCaseIds}) OR judgment_case_id NOT IN (SELECT id FROM judgment_case WHERE tenant_id=${tenant}));`,
    `DELETE FROM uploaded_file WHERE document_id IN (${recordedDocument});`,
    `DELETE FROM document WHERE tenant_id=${tenant} AND id NOT IN (${seedDocumentIds});`,
    `DELETE FROM user_organization WHERE organization_id IN (${notSeedOrganization});`,
    `DELETE FROM user_viewable_organization WHERE organization_id IN (${notSeedOrganization});`,
    `DELETE FROM organization WHERE tenant_id=${tenant} AND id NOT IN (${keptOrganizationIds});`,
  ].join("\n");
};

export const buildAccessTeardownSql = (
  tenantId: string,
  keptOrganizationIds?: string[],
): string => {
  const users = ["user-superAdmin", `user-owner-${tenantId}`, "user-member"];
  const roles = [
    "role-superAdmin",
    `role-owner-${tenantId}`,
    `role-member-${tenantId}`,
  ];
  const userIds = users.map(toSqlLiteral).join(",");
  const roleIds = roles.map(toSqlLiteral).join(",");
  const tenant = toSqlLiteral(tenantId);
  const scope = `SELECT id FROM user_account WHERE tenant_id=${tenant} OR tenant_id IS NULL`;
  const organizations = keptOrganizationIds
    ? keptOrganizationIds.map(toSqlLiteral).join(",") || "NULL"
    : `SELECT id FROM organization WHERE tenant_id=${tenant}`;
  return [
    `DELETE FROM session WHERE user_id IN (${scope});`,
    `DELETE FROM user_role WHERE user_id IN (${scope}) AND user_id NOT IN (${userIds});`,
    `DELETE FROM user_organization WHERE user_id IN (${scope}) AND NOT (user_id IN (${userIds}) AND (organization_id IN (${organizations}) OR organization_id NOT IN (SELECT id FROM organization WHERE tenant_id=${tenant})));`,
    `DELETE FROM user_viewable_organization WHERE user_id IN (${scope}) AND NOT (user_id IN (${userIds}) AND (organization_id IN (${organizations}) OR organization_id NOT IN (SELECT id FROM organization WHERE tenant_id=${tenant})));`,
    `DELETE FROM user_account WHERE id NOT IN (${userIds}) AND id IN (${scope});`,
    `DELETE FROM role WHERE id NOT IN (${roleIds}) AND (tenant_id=${tenant} OR tenant_id IS NULL) AND id NOT IN (SELECT role_id FROM user_role WHERE NOT (user_id IN (${scope}) AND user_id NOT IN (${userIds})));`,
  ].join("\n");
};

export const buildTeardownCountQueries = (
  sql: string,
): { table: string; query: string }[] => {
  const conditionsByTable = new Map<string, string[]>();
  for (const statement of sql
    .split(";")
    .map((value) => value.trim())
    .filter(Boolean)) {
    const match = /^DELETE FROM (\w+)(.*)$/s.exec(statement);
    if (!match) throw new Error("Invalid teardown statement");
    const table = match[1] as string;
    const clause = (match[2] as string).trim();
    const condition =
      clause.length === 0 ? "1=1" : clause.replace(/^WHERE\s+/s, "");
    conditionsByTable.set(table, [
      ...(conditionsByTable.get(table) ?? []),
      condition,
    ]);
  }
  return [...conditionsByTable].map(([table, conditions]) => ({
    table,
    query: `SELECT COUNT(*) AS count FROM ${table} WHERE ${conditions.map((condition) => `(${condition})`).join(" OR ")};`,
  }));
};
