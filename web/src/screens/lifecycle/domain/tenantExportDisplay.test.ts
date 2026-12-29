import { describe, expect, it } from "vitest";
import {
  deletionDateSentence,
  formatDeletionDate,
} from "./tenantExportDisplay.js";

describe("tenantExportDisplay", () => {
  it.each([
    {
      name: "no deletion date",
      value: null,
      formatted: null,
      sentence: "削除の予定はありません。",
    },
    {
      name: "a deletion date given in UTC shows the Tokyo calendar date",
      value: "2027-03-31T15:00:00.000Z",
      formatted: "2027年4月1日",
      sentence: "2027年4月1日に、このテナントのデータはすべて削除されます。",
    },
    {
      name: "a deletion date in the middle of a UTC day keeps its date",
      value: "2027-03-31T00:00:00.000Z",
      formatted: "2027年3月31日",
      sentence: "2027年3月31日に、このテナントのデータはすべて削除されます。",
    },
  ])("$name", ({ value, formatted, sentence }) => {
    expect(formatDeletionDate(value)).toBe(formatted);
    expect(deletionDateSentence(value)).toBe(sentence);
  });
});
