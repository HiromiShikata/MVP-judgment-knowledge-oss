export type LegalKind =
  "termsOfService" | "privacyPolicy" | "commercialTransactions";

export type SignupPlan = {
  code: string;
  name: string;
  description: string;
  priceTaxIncludedYen: number;
  priceTaxExcludedYen: number;
  userLimit: number;
  consultationLimitPerPeriod: number;
  documentExtractionLimitPerPeriod: number;
};

export type SignupLegalVersions = {
  termsOfServiceVersion: string;
  privacyPolicyVersion: string;
  commercialTransactionsVersion: string;
};

export type SignupOffering = {
  plans: SignupPlan[];
  legal: SignupLegalVersions;
  contactEmail: string | null;
};

export type LegalDocument = {
  version: string;
  bodyMarkdown: string;
};
