export type SubscriptionPlan = {
  code: string;
  name: string;
  description: string;
  priceTaxIncludedYen: number;
  priceTaxExcludedYen: number;
  stripePriceId: string;
  userLimit: number;
  consultationLimitPerPeriod: number;
  documentExtractionLimitPerPeriod: number;
};
