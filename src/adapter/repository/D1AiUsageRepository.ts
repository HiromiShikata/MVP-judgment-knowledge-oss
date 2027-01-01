import type { D1DatabaseLike } from "./D1JudgmentCaseRepository.js";

export class D1AiUsageRepository {
  private reservationQueue: Promise<void> = Promise.resolve();

  constructor(private readonly database: D1DatabaseLike) {}

  async reserve(input: {
    kind: "consultation" | "extraction";
    limit: number;
    now: Date;
  }): Promise<boolean> {
    let reserved = false;
    const operation = this.reservationQueue.then(async () => {
      const usageDate = input.now.toISOString().slice(0, 10);
      const existing = await this.database
        .prepare(
          "SELECT count FROM ai_daily_usage WHERE usage_date=? AND kind=?",
        )
        .bind(usageDate, input.kind)
        .first<{ count: number }>();
      if (existing && Number(existing.count) >= input.limit) return;
      const result = (await this.database
        .prepare(
          "INSERT INTO ai_daily_usage (usage_date, kind, count) VALUES (?, ?, 1) ON CONFLICT(usage_date, kind) DO UPDATE SET count = count + 1 WHERE ai_daily_usage.count < ?",
        )
        .bind(usageDate, input.kind, input.limit)
        .run()) as { meta?: { changes?: number }; success?: boolean };
      reserved =
        result.meta?.changes === undefined
          ? result.success === true
          : result.meta.changes === 1;
    });
    this.reservationQueue = operation.then(
      () => undefined,
      () => undefined,
    );
    await operation;
    return reserved;
  }
}
