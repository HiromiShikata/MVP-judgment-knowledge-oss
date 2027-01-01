export type StripeWebhookEvent = {
  eventId: string;
  receivedAt: Date;
  processedAt: Date | null;
};
