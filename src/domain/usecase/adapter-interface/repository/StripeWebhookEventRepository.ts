import type { StripeWebhookEvent } from "../../../entity/StripeWebhookEvent.js";

export interface StripeWebhookEventRepository {
  findStripeWebhookEvent(eventId: string): Promise<StripeWebhookEvent | null>;
  saveStripeWebhookEvent(event: StripeWebhookEvent): Promise<void>;
  claimStripeWebhookEvent(input: {
    eventId: string;
    claimedAt: Date;
    staleBefore: Date;
  }): Promise<boolean>;
  releaseStripeWebhookEvent(eventId: string): Promise<void>;
  markStripeWebhookEventProcessed(
    eventId: string,
    processedAt: Date,
  ): Promise<void>;
}
