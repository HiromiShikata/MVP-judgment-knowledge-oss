import type {
  TenantDataExport,
  TenantDataPort,
} from "../../domain/usecase/adapter-interface/repository/TenantDataRepository.js";
import type {
  D1DatabaseLike,
  D1Statement,
} from "./D1JudgmentCaseRepository.js";

export type TenantTablePlan = {
  table: string;
  exportColumns: string[];
  scope: string;
  deleteSql: string | null;
};

const USERS_OF_TENANT =
  "user_id IN (SELECT id FROM user_account WHERE tenant_id = ?)";
const DOCUMENTS_OF_TENANT =
  "document_id IN (SELECT id FROM document WHERE tenant_id = ?)";
const JUDGMENT_CASES_OF_TENANT =
  "judgment_case_id IN (SELECT id FROM judgment_case WHERE tenant_id = ?)";
const CONSULTATIONS_OF_TENANT =
  "consultation_id IN (SELECT id FROM consultation WHERE tenant_id = ?)";
const EMAILS_OF_TENANT =
  "email IN (SELECT email FROM user_account WHERE tenant_id = ?)";
const TENANT = "tenant_id = ?";

const rowsTable = (
  table: string,
  exportColumns: string[],
  scope: string,
): TenantTablePlan => ({
  table,
  exportColumns,
  scope,
  deleteSql: `DELETE FROM ${table} WHERE ${scope}`,
});

export const tenantTablePlans: TenantTablePlan[] = [
  rowsTable("uploaded_file", ["document_id"], DOCUMENTS_OF_TENANT),
  rowsTable(
    "consultation_attachment",
    [
      "id",
      "tenant_id",
      "consultation_id",
      "judgment_case_id",
      "kind",
      "file_name",
      "media_type",
      "byte_size",
      "created_at",
    ],
    TENANT,
  ),
  rowsTable(
    "judgment_case_decider",
    ["judgment_case_id", "decider_id"],
    JUDGMENT_CASES_OF_TENANT,
  ),
  rowsTable(
    "judgment_case_criterion",
    ["judgment_case_id", "criterion_id"],
    JUDGMENT_CASES_OF_TENANT,
  ),
  rowsTable(
    "consultation_judgment_case",
    ["consultation_id", "judgment_case_id", "rank"],
    CONSULTATIONS_OF_TENANT,
  ),
  rowsTable(
    "consultation",
    [
      "id",
      "tenant_id",
      "situation",
      "asker_id",
      "created_at",
      "recorded_judgment_case_id",
    ],
    TENANT,
  ),
  rowsTable(
    "judgment_case",
    [
      "id",
      "tenant_id",
      "document_id",
      "issue_number",
      "article_title",
      "pdf_page",
      "printed_page",
      "situation",
      "decision",
      "reason",
      "quote",
      "status",
    ],
    TENANT,
  ),
  rowsTable("decider", ["id", "tenant_id", "organization_id", "name"], TENANT),
  rowsTable(
    "document",
    [
      "id",
      "tenant_id",
      "issue_number",
      "title",
      "url",
      "page_count",
      "kind",
      "status",
    ],
    TENANT,
  ),
  rowsTable("judgment_criterion", ["id", "tenant_id", "name"], TENANT),
  rowsTable(
    "user_organization",
    ["user_id", "organization_id"],
    USERS_OF_TENANT,
  ),
  rowsTable(
    "user_viewable_organization",
    ["user_id", "organization_id"],
    USERS_OF_TENANT,
  ),
  rowsTable("organization", ["id", "tenant_id", "name"], TENANT),
  rowsTable("user_role", ["user_id", "role_id"], USERS_OF_TENANT),
  rowsTable("session", ["user_id", "tenant_id", "expires_at"], USERS_OF_TENANT),
  rowsTable(
    "password_reset_request",
    ["id", "user_id", "expires_at", "consumed_at"],
    USERS_OF_TENANT,
  ),
  rowsTable(
    "user_totp_factor",
    [
      "user_id",
      "confirmed_at",
      "last_used_time_step",
      "failed_attempt_count",
      "locked_until",
    ],
    USERS_OF_TENANT,
  ),
  rowsTable(
    "login_challenge",
    ["id", "user_id", "tenant_id", "expires_at", "purpose"],
    USERS_OF_TENANT,
  ),
  rowsTable(
    "signup_request",
    ["id", "email", "expires_at", "consumed_at"],
    EMAILS_OF_TENANT,
  ),
  rowsTable(
    "terms_agreement",
    [
      "id",
      "tenant_id",
      "user_id",
      "terms_of_service_version",
      "privacy_policy_version",
      "agreed_at",
    ],
    TENANT,
  ),
  rowsTable(
    "audit_log_entry",
    [
      "id",
      "tenant_id",
      "actor_user_id",
      "actor_email",
      "action",
      "target_type",
      "target_id",
      "occurred_at",
      "ip_address",
    ],
    TENANT,
  ),
  rowsTable(
    "tenant_usage_period",
    [
      "tenant_id",
      "period_start",
      "consultation_count",
      "document_extraction_count",
    ],
    TENANT,
  ),
  rowsTable("oidc_login_attempt", ["tenant_id", "expires_at"], TENANT),
  rowsTable(
    "tenant_oidc_connection",
    ["tenant_id", "issuer", "client_id", "enabled"],
    TENANT,
  ),
  rowsTable(
    "user_account",
    ["id", "tenant_id", "email", "name", "status"],
    TENANT,
  ),
  rowsTable("role", ["id", "tenant_id", "name", "kind", "permissions"], TENANT),
  rowsTable(
    "tenant_subscription",
    [
      "tenant_id",
      "plan_code",
      "status",
      "stripe_customer_id",
      "stripe_subscription_id",
      "current_period_start",
      "current_period_end",
      "cancel_at_period_end",
      "started_at",
      "ended_at",
      "data_deleted_at",
    ],
    TENANT,
  ),
  rowsTable(
    "tenant",
    ["id", "name", "login_methods", "allowed_email_domain", "totp_required"],
    "id = ?",
  ),
];

export const tenantExcludedTables: string[] = [
  "error_notification",
  "stripe_webhook_event",
];

export class D1TenantData implements TenantDataPort {
  constructor(private readonly database: D1DatabaseLike) {}

  async exportAll(tenantId: string): Promise<TenantDataExport> {
    const exported: TenantDataExport = {};
    for (const plan of tenantTablePlans) {
      const result = await this.database
        .prepare(
          `SELECT ${plan.exportColumns.join(", ")} FROM ${plan.table} WHERE ${plan.scope}`,
        )
        .bind(tenantId)
        .all();
      exported[plan.table] = result.results;
    }
    return exported;
  }

  async deleteAll(tenantId: string): Promise<void> {
    if (this.database.batch === undefined)
      throw new Error("D1 batch is not available");
    const statements: D1Statement[] = tenantTablePlans.flatMap((plan) =>
      plan.deleteSql === null
        ? []
        : [this.database.prepare(plan.deleteSql).bind(tenantId)],
    );
    await this.database.batch(statements);
  }
}
