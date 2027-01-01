import type { StripeWebhookEvent } from "../../domain/entity/StripeWebhookEvent.js";
import type { StripeWebhookEventRepository } from "../../domain/usecase/adapter-interface/repository/StripeWebhookEventRepository.js";
import type { D1DatabaseLike } from "./D1JudgmentCaseRepository.js";

const optionalDate = (value: unknown): Date | null =>
  value === null || value === undefined ? null : new Date(String(value));

export class D1StripeWebhookEventRepository
  implements StripeWebhookEventRepository
{
  constructor(private readonly database: D1DatabaseLike) {}

  async findStripeWebhookEvent(
    eventId: string,
  ): Promise<StripeWebhookEvent | null> {
    const row = await this.database
      .prepare(
        "SELECT event_id, received_at, processed_at FROM stripe_webhook_event WHERE event_id = ?",
      )
      .bind(eventId)
      .first();
    return row === null
      ? null
      : {
          eventId: String(row.event_id),
          receivedAt: new Date(String(row.received_at)),
          processedAt: optionalDate(row.processed_at),
        };
  }

  async saveStripeWebhookEvent(event: StripeWebhookEvent): Promise<void> {
    await this.database
      .prepare(
        "INSERT INTO stripe_webhook_event (event_id, received_at, processed_at) VALUES (?, ?, ?)",
      )
      .bind(
        event.eventId,
        event.receivedAt.toISOString(),
        event.processedAt?.toISOString() ?? null,
      )
      .run();
  }

  async claimStripeWebhookEvent(input: {
    eventId: string;
    claimedAt: Date;
    staleBefore: Date;
  }): Promise<boolean> {
    const row = await this.database
      .prepare(
        "INSERT INTO stripe_webhook_event (event_id, received_at, processed_at) VALUES (?, ?, NULL) ON CONFLICT(event_id) DO UPDATE SET received_at = excluded.received_at WHERE stripe_webhook_event.processed_at IS NULL AND stripe_webhook_event.received_at < ? RETURNING event_id",
      )
      .bind(
        input.eventId,
        input.claimedAt.toISOString(),
        input.staleBefore.toISOString(),
      )
      .first();
    return row !== null;
  }

  async releaseStripeWebhookEvent(eventId: string): Promise<void> {
    await this.database
      .prepare(
        "DELETE FROM stripe_webhook_event WHERE event_id = ? AND processed_at IS NULL",
      )
      .bind(eventId)
      .run();
  }

  async markStripeWebhookEventProcessed(
    eventId: string,
    processedAt: Date,
  ): Promise<void> {
    await this.database
      .prepare(
        "UPDATE stripe_webhook_event SET processed_at = ? WHERE event_id = ?",
      )
      .bind(processedAt.toISOString(), eventId)
      .run();
  }
}
