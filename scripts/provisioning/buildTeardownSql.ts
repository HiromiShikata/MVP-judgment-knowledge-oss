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
    `DELETE FROM judgment_criterion WHERE tenant_id=${tenant} AND id NOT IN (${seedCriterionIds}) AND id NOT IN (SELECT criterion_id FROM judgment_case_criterion);`,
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
  const pairs = users
    .map(
      (user, index) =>
        `(${toSqlLiteral(user)},${toSqlLiteral(roles[index] as string)})`,
    )
    .join(",");
  // Record teardown has already removed non-seed organizations when no list is supplied.
  const organizations = keptOrganizationIds
    ? keptOrganizationIds.map(toSqlLiteral).join(",") || "NULL"
    : `SELECT id FROM organization WHERE tenant_id=${tenant}`;
  return [
    `DELETE FROM session WHERE user_id IN (${scope});`,
    `DELETE FROM user_role WHERE user_id IN (${scope}) AND (user_id, role_id) NOT IN (VALUES ${pairs});`,
    `DELETE FROM user_organization WHERE user_id IN (${scope}) AND NOT (user_id IN (${userIds}) AND organization_id IN (${organizations}));`,
    `DELETE FROM user_viewable_organization WHERE user_id IN (${scope}) AND NOT (user_id IN (${userIds}) AND organization_id IN (${organizations}));`,
    `DELETE FROM user_account WHERE id NOT IN (${userIds}) AND id IN (${scope});`,
    `DELETE FROM role WHERE id NOT IN (${roleIds}) AND (tenant_id=${tenant} OR tenant_id IS NULL);`,
  ].join("\n");
};
