import { UnavailableError } from "../../entity/DomainError.js";
import type { SubscriptionPlan } from "../../entity/SubscriptionPlan.js";
import type {
  LegalDocumentKind,
  LegalVersions,
} from "../adapter-interface/paidSaasPorts.js";
import type { AppDependencies } from "../adapter-interface/ports.js";

export const legalDocumentKinds: LegalDocumentKind[] = [
  "termsOfService",
  "privacyPolicy",
  "commercialTransactions",
];

export type SignupOffering = {
  plans: Omit<SubscriptionPlan, "stripePriceId">[];
  legal: {
    termsOfServiceVersion: string;
    privacyPolicyVersion: string;
    commercialTransactionsVersion: string;
  };
  contactEmail: string | null;
};

const legalVersionKey: Record<LegalDocumentKind, keyof LegalVersions> = {
  termsOfService: "termsOfService",
  privacyPolicy: "privacyPolicy",
  commercialTransactions: "commercialTransactions",
};

export const signupOfferingGet = async (
  dependencies: AppDependencies,
): Promise<SignupOffering> => {
  const { plans, legalVersions } = dependencies.paidSaas;
  if (plans.length === 0) throw new UnavailableError();
  for (const kind of legalDocumentKinds) {
    if (legalVersions[legalVersionKey[kind]].trim() === "")
      throw new UnavailableError();
    const document = await dependencies.legalDocuments.get(kind);
    if (document === null) throw new UnavailableError();
  }
  return {
    plans: plans.map((plan) => ({
      code: plan.code,
      name: plan.name,
      description: plan.description,
      priceTaxIncludedYen: plan.priceTaxIncludedYen,
      priceTaxExcludedYen: plan.priceTaxExcludedYen,
      userLimit: plan.userLimit,
      consultationLimitPerPeriod: plan.consultationLimitPerPeriod,
      documentExtractionLimitPerPeriod: plan.documentExtractionLimitPerPeriod,
    })),
    legal: {
      termsOfServiceVersion: legalVersions.termsOfService,
      privacyPolicyVersion: legalVersions.privacyPolicy,
      commercialTransactionsVersion: legalVersions.commercialTransactions,
    },
    contactEmail: dependencies.contactEmail,
  };
};
