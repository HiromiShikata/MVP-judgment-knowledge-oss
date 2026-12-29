import type { StripeWebhookEvent } from "../../domain/entity/StripeWebhookEvent.js";
import type { StripeWebhookEventRepository } from "../../domain/usecase/adapter-interface/repository/StripeWebhookEventRepository.js";

export class InMemoryStripeWebhookEventRepository
  implements StripeWebhookEventRepository
{
  private readonly events = new Map<string, StripeWebhookEvent>();

  async findStripeWebhookEvent(eventId: string) {
    return this.events.get(eventId) ?? null;
  }

  async saveStripeWebhookEvent(event: StripeWebhookEvent) {
    if (this.events.has(event.eventId))
      throw new Error("StripeWebhookEvent already exists");
    this.events.set(event.eventId, event);
  }

  async claimStripeWebhookEvent(input: {
    eventId: string;
    claimedAt: Date;
    staleBefore: Date;
  }) {
    const event = this.events.get(input.eventId);
    if (
      event !== undefined &&
      (event.processedAt !== null ||
        event.receivedAt.getTime() >= input.staleBefore.getTime())
    )
      return false;
    this.events.set(input.eventId, {
      eventId: input.eventId,
      receivedAt: input.claimedAt,
      processedAt: null,
    });
    return true;
  }

  async releaseStripeWebhookEvent(eventId: string) {
    const event = this.events.get(eventId);
    if (event !== undefined && event.processedAt === null)
      this.events.delete(eventId);
  }

  async markStripeWebhookEventProcessed(eventId: string, processedAt: Date) {
    const event = this.events.get(eventId);
    if (!event) throw new Error("StripeWebhookEvent not found");
    this.events.set(eventId, { ...event, processedAt });
  }
}
