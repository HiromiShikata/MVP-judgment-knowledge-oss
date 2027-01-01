export type ErrorNotification = {
  fingerprint: string;
  day: string;
  count: number;
  firstOccurredAt: Date;
  notifiedAt: Date | null;
  summary: string;
};
