import type { ErrorNotification } from "../../domain/entity/ErrorNotification.js";
import type { ErrorNotificationRepository } from "../../domain/usecase/adapter-interface/repository/ErrorNotificationRepository.js";

export class InMemoryErrorNotificationRepository
  implements ErrorNotificationRepository
{
  private readonly notifications = new Map<string, ErrorNotification>();

  async incrementErrorNotificationCount(input: {
    fingerprint: string;
    day: string;
    occurredAt: Date;
    summary: string;
  }): Promise<ErrorNotification> {
    const key = `${input.fingerprint}|${input.day}`;
    const current = this.notifications.get(key);
    const next: ErrorNotification = current
      ? { ...current, count: current.count + 1 }
      : {
          fingerprint: input.fingerprint,
          day: input.day,
          count: 1,
          firstOccurredAt: input.occurredAt,
          notifiedAt: null,
          summary: input.summary,
        };
    this.notifications.set(key, next);
    return next;
  }

  async claimErrorNotificationMail(input: {
    fingerprint: string;
    day: string;
    notifiedAt: Date;
  }): Promise<boolean> {
    const key = `${input.fingerprint}|${input.day}`;
    const current = this.notifications.get(key);
    if (!current || current.notifiedAt !== null) return false;
    this.notifications.set(key, { ...current, notifiedAt: input.notifiedAt });
    return true;
  }
}
