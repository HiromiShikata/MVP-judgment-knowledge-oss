import type { Meta, StoryObj } from "@storybook/react";
import { DocumentJudgmentList } from "./documentJudgmentList";

const meta = {
  title: "Documents/DocumentJudgmentList",
  component: DocumentJudgmentList,
  args: {
    judgments: [
      {
        id: "case-4",
        situation:
          "リリース処理が変更履歴を保護ブランチへ直接 push しようとして拒否され、公開処理まで進めなかった。",
        decision:
          "変更履歴を書き込むプラグインを外し、既存の変更履歴ファイルはそのまま残して公開成功も狙う。",
        reason:
          "保護ブランチの制約を迂回せず、既に成功している同種パッケージの公開方式に合わせるため。",
        criteria: ["実行可能性", "影響範囲"],
        deciders: [],
        citation: { quote: "This change matches that configuration." },
      },
      {
        id: "case-22",
        situation:
          "同じ entity を参照する複数 property が mutation input で重複し、nullable と配列の型情報も失われていた。",
        decision:
          "参照入力名を元 property に結び付け、nullability と配列性を GraphQL list 型へ反映する。",
        reason:
          "異なる参照を別フィールドとして保ち、入力定義どおり必須性と複数要素の形を表すため。",
        deciders: [],
        citation: {
          quote:
            "Mutation input types now name reference fields after the source property and honor nullability, so two references to the same entity no longer produce duplicate fields and nullable references are no longer required.",
        },
      },
    ],
    canConfirm: true,
    onConfirm: () => {},
  },
} satisfies Meta<typeof DocumentJudgmentList>;
export default meta;
export const Review: StoryObj<typeof meta> = {};
export const Extracted: StoryObj<typeof meta> = { args: { canConfirm: false } };

export const EmptyReview: StoryObj<typeof meta> = {
  args: { judgments: [], onRetry: () => {} },
};

export const RetryWithJudgments: StoryObj<typeof meta> = {
  args: { onRetry: () => {} },
};
