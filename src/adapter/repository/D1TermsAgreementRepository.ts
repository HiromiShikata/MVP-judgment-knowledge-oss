import type { TermsAgreement } from "../../domain/entity/TermsAgreement.js";
import type { TermsAgreementRepository } from "../../domain/usecase/adapter-interface/repository/TermsAgreementRepository.js";
import type { D1DatabaseLike } from "./D1JudgmentCaseRepository.js";

type TermsAgreementRow = {
  id: string;
  tenant_id: string;
  user_id: string;
  terms_of_service_version: string;
  privacy_policy_version: string;
  agreed_at: string;
};

export class D1TermsAgreementRepository implements TermsAgreementRepository {
  constructor(private readonly database: D1DatabaseLike) {}

  async listTermsAgreements(tenantId: string): Promise<TermsAgreement[]> {
    const rows = await this.database
      .prepare(
        "SELECT id,tenant_id,user_id,terms_of_service_version,privacy_policy_version,agreed_at FROM terms_agreement WHERE tenant_id=? ORDER BY agreed_at",
      )
      .bind(tenantId)
      .all<TermsAgreementRow>();
    return rows.results.map((row) => ({
      id: row.id,
      tenantId: row.tenant_id,
      userId: row.user_id,
      termsOfServiceVersion: row.terms_of_service_version,
      privacyPolicyVersion: row.privacy_policy_version,
      agreedAt: new Date(row.agreed_at),
    }));
  }

  async saveTermsAgreement(agreement: TermsAgreement): Promise<void> {
    await this.database
      .prepare(
        "INSERT INTO terms_agreement (id,tenant_id,user_id,terms_of_service_version,privacy_policy_version,agreed_at) VALUES (?,?,?,?,?,?)",
      )
      .bind(
        agreement.id,
        agreement.tenantId,
        agreement.userId,
        agreement.termsOfServiceVersion,
        agreement.privacyPolicyVersion,
        agreement.agreedAt.toISOString(),
      )
      .run();
  }
}
