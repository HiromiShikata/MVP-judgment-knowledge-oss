import type { TermsAgreement } from "../../domain/entity/TermsAgreement.js";
import type { TermsAgreementRepository } from "../../domain/usecase/adapter-interface/repository/TermsAgreementRepository.js";

export class InMemoryTermsAgreementRepository
  implements TermsAgreementRepository
{
  constructor(private readonly agreements: TermsAgreement[] = []) {}

  async listTermsAgreements(tenantId: string) {
    return this.agreements.filter(
      (agreement) => agreement.tenantId === tenantId,
    );
  }

  async saveTermsAgreement(agreement: TermsAgreement) {
    this.agreements.push(agreement);
  }
}
