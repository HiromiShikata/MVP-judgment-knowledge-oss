import type { ErrorNotification } from "../../domain/entity/ErrorNotification.js";
import type { ErrorNotificationRepository } from "../../domain/usecase/adapter-interface/repository/ErrorNotificationRepository.js";
import type { D1DatabaseLike } from "./D1JudgmentCaseRepository.js";
import { d1Changes } from "./d1Changes.js";

export class D1ErrorNotificationRepository
  implements ErrorNotificationRepository
{
  constructor(private readonly database: D1DatabaseLike) {}

  async incrementErrorNotificationCount(input: {
    fingerprint: string;
    day: string;
    occurredAt: Date;
    summary: string;
  }): Promise<ErrorNotification> {
    const row = await this.database
      .prepare(
        "INSERT INTO error_notification (fingerprint, day, count, first_occurred_at, notified_at, summary) VALUES (?, ?, 1, ?, NULL, ?) ON CONFLICT (fingerprint, day) DO UPDATE SET count = count + 1 RETURNING fingerprint, day, count, first_occurred_at, notified_at, summary",
      )
      .bind(
        input.fingerprint,
        input.day,
        input.occurredAt.toISOString(),
        input.summary,
      )
      .first<Record<string, unknown>>();
    if (!row) throw new Error("error_notification upsert returned no row");
    return {
      fingerprint: String(row.fingerprint),
      day: String(row.day),
      count: Number(row.count),
      firstOccurredAt: new Date(String(row.first_occurred_at)),
      notifiedAt:
        typeof row.notified_at === "string" ? new Date(row.notified_at) : null,
      summary: String(row.summary),
    };
  }

  async claimErrorNotificationMail(input: {
    fingerprint: string;
    day: string;
    notifiedAt: Date;
  }): Promise<boolean> {
    const result = await this.database
      .prepare(
        "UPDATE error_notification SET notified_at = ? WHERE fingerprint = ? AND day = ? AND notified_at IS NULL",
      )
      .bind(input.notifiedAt.toISOString(), input.fingerprint, input.day)
      .run();
    return d1Changes(result) === 1;
  }
}
