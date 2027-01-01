import type { TermsAgreement } from "../../../entity/TermsAgreement.js";

export interface TermsAgreementRepository {
  listTermsAgreements(tenantId: string): Promise<TermsAgreement[]>;
  saveTermsAgreement(agreement: TermsAgreement): Promise<void>;
}
