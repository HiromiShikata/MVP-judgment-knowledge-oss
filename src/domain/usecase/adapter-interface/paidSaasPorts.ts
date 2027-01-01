import type { SubscriptionPlan } from "../../entity/SubscriptionPlan.js";

export interface Clock {
  now(): Date;
}

export interface TokenGenerator {
  generate(): string;
}

export interface SecretCipher {
  encrypt(plainText: string): Promise<string>;
  decrypt(cipherText: string): Promise<string>;
}

export type MailMessage = { to: string; subject: string; text: string };

export interface MailPort {
  send(message: MailMessage): Promise<void>;
}

export type StripeSubscriptionStatus =
  | "active"
  | "canceled"
  | "incomplete"
  | "incomplete_expired"
  | "past_due"
  | "paused"
  | "trialing"
  | "unpaid";

export type StripeSubscriptionSnapshot = {
  stripeCustomerId: string;
  stripeSubscriptionId: string;
  status: StripeSubscriptionStatus;
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  cancelAtPeriodEnd: boolean;
};

export type StripeCheckoutSessionSnapshot = {
  id: string;
  url: string | null;
  stripePriceId: string | null;
};

export type StripeWebhookEnvelope = {
  eventId: string;
  type: string;
  stripeSubscriptionId: string | null;
};

export interface PaymentPort {
  createCustomer(input: {
    tenantId: string;
    email: string;
    name: string;
    idempotencyKey: string;
  }): Promise<string>;
  createCheckoutSession(input: {
    tenantId: string;
    stripeCustomerId: string;
    stripePriceId: string;
    successUrl: string;
    cancelUrl: string;
    idempotencyKey: string;
  }): Promise<string>;
  createPortalSession(input: {
    stripeCustomerId: string;
    returnUrl: string;
  }): Promise<string>;
  getSubscription(
    stripeSubscriptionId: string,
  ): Promise<StripeSubscriptionSnapshot>;
  listCustomerSubscriptions(
    stripeCustomerId: string,
  ): Promise<StripeSubscriptionSnapshot[]>;
  listOpenCheckoutSessions(
    stripeCustomerId: string,
  ): Promise<StripeCheckoutSessionSnapshot[]>;
  expireCheckoutSession(checkoutSessionId: string): Promise<void>;
  openInvoiceUrl(stripeCustomerId: string): Promise<string | null>;
  verifyWebhook(
    rawBody: string,
    signature: string,
  ): Promise<StripeWebhookEnvelope>;
}

export type OidcDiscovery = {
  authorizationEndpoint: string;
  tokenEndpoint: string;
  jwksUri: string;
  issuer: string;
};

export interface OidcPort {
  discover(issuer: string): Promise<OidcDiscovery>;
  buildAuthorizationUrl(input: {
    discovery: OidcDiscovery;
    clientId: string;
    redirectUri: string;
    state: string;
    nonce: string;
    codeChallenge: string;
  }): string;
  exchangeCode(input: {
    discovery: OidcDiscovery;
    clientId: string;
    clientSecret: string;
    redirectUri: string;
    code: string;
    codeVerifier: string;
    expectedNonce: string;
  }): Promise<{ email: string; emailVerified: boolean; nonce: string }>;
}

export type LegalDocumentKind =
  "termsOfService" | "privacyPolicy" | "commercialTransactions";

export type LegalDocument = { version: string; bodyMarkdown: string };

export interface LegalDocumentPort {
  get(kind: LegalDocumentKind): Promise<LegalDocument | null>;
}

export type LegalVersions = {
  termsOfService: string;
  privacyPolicy: string;
  commercialTransactions: string;
};

export type PaidSaasConfig = {
  enabled: boolean;
  productName: string;
  plans: SubscriptionPlan[];
  appBaseUrl: string;
  errorNotificationTo: string | null;
  contactEmail: string | null;
  tenantDataDeletionEnabled: boolean;
  legalVersions: LegalVersions;
};
