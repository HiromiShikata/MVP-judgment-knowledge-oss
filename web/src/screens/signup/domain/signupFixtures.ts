import type { LegalDocument, SignupPlan } from "./signupTypes";

export const signupPlanFixture: SignupPlan = {
  code: "standard",
  name: "スタンダード",
  description: "小規模な組織の共有に",
  priceTaxIncludedYen: 11000,
  priceTaxExcludedYen: 10000,
  userLimit: 10,
  consultationLimitPerPeriod: 100,
  documentExtractionLimitPerPeriod: 20,
};

export const legalDocumentFixture: LegalDocument = {
  version: "2026-12-01",
  bodyMarkdown: [
    "# 利用規約",
    "",
    "## 第1条（目的）",
    "この規約は、本サービスの利用条件を定めます。",
    "",
    "- 利用者は、ログイン情報を第三者に渡しません。",
    "- 契約期間の末に解約できます。",
    "",
    "<script>alert(1)</script>",
  ].join("\n"),
};
