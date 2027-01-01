export const nextUtcMidnight = (now: Date): Date => {
  const midnight = new Date(now.getTime());
  midnight.setUTCHours(24, 0, 0, 0);
  return midnight;
};

export class AiDailyLimitExceededError extends Error {
  readonly resumeAt: Date;

  constructor(resumeAt: Date) {
    const jstDate = new Date(resumeAt.getTime() + 9 * 60 * 60 * 1000);
    super(
      `1日の利用上限に達しました。${jstDate.getUTCFullYear()}年${jstDate.getUTCMonth() + 1}月${jstDate.getUTCDate()}日 09:00（日本時間）以降に利用できます。`,
    );
    this.name = "AiDailyLimitExceededError";
    this.resumeAt = resumeAt;
  }
}
