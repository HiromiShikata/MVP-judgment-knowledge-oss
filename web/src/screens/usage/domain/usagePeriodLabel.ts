const periodFormatter = new Intl.DateTimeFormat("ja-JP", {
  year: "numeric",
  month: "long",
  timeZone: "Asia/Tokyo",
});

export const usagePeriodLabel = (periodStart: string): string =>
  `${periodFormatter.format(new Date(periodStart))}の利用量`;
