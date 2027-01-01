import { DomainError } from "../../entity/DomainError.js";

export type UsageLimitKind = "user" | "consultation" | "documentExtraction";

const messages: Record<
  UsageLimitKind,
  { label: string; unit: string; verb: string }
> = {
  user: { label: "利用者数", unit: "人", verb: "追加できません" },
  consultation: { label: "AI への相談", unit: "回", verb: "利用できません" },
  documentExtraction: {
    label: "資料の取り込み",
    unit: "回",
    verb: "利用できません",
  },
};

const formatJapaneseDate = (date: Date) =>
  `${date.getUTCFullYear()}年${date.getUTCMonth() + 1}月${date.getUTCDate()}日`;

export class UsageLimitError extends DomainError {
  constructor(kind: UsageLimitKind, limit: number, renewalDate: Date) {
    const { label, unit, verb } = messages[kind];
    super(
      `${label}の上限（${limit} ${unit}）に達したため、次の更新日（${formatJapaneseDate(renewalDate)}）まで${verb}。`,
      "conflict",
    );
  }
}
