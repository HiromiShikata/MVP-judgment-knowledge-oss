import type { ErrorNotification } from "../../../entity/ErrorNotification.js";

export interface ErrorNotificationRepository {
  incrementErrorNotificationCount(input: {
    fingerprint: string;
    day: string;
    occurredAt: Date;
    summary: string;
  }): Promise<ErrorNotification>;
  claimErrorNotificationMail(input: {
    fingerprint: string;
    day: string;
    notifiedAt: Date;
  }): Promise<boolean>;
}
