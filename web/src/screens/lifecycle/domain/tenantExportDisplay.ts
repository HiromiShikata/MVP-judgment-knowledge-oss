export type OriginalDocumentFile = { id: string; title: string };

export const formatDeletionDate = (value: string | null): string | null => {
  if (value === null) return null;
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date(value));
};

export const deletionDateSentence = (value: string | null): string => {
  const formatted = formatDeletionDate(value);
  return formatted === null
    ? "削除の予定はありません。"
    : `${formatted}に、このテナントのデータはすべて削除されます。`;
};
