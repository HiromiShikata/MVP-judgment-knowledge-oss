import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  type DocumentJudgment,
  DocumentJudgmentList,
} from "./documentJudgmentList";

const guidance =
  "資料から判断を取り出せませんでした。もう一度抽出するか、判断が書かれた別の資料を登録してください。文字が画像になっている PDF と、書体を埋め込んでいない PDF は、文字を読み取れないことがあります。その場合は、書体を埋め込んだ PDF か、Web ページの URL を登録してください。";

const guidanceLead = "資料から判断を取り出せませんでした。";

const judgment: DocumentJudgment = {
  id: "case-1",
  situation: "situation",
  decision: "decision",
  reason: "reason",
  deciders: [],
  citation: null,
};

describe("DocumentJudgmentList extraction guidance", () => {
  it.each([
    {
      name: "no judgment with retry shows the guidance and the retry button",
      judgments: [],
      onRetry: () => {},
      canExtract: true,
      expectGuidance: true,
      expectButton: true,
    },
    {
      name: "judgments present with retry show the button without the guidance",
      judgments: [judgment],
      onRetry: () => {},
      canExtract: true,
      expectGuidance: false,
      expectButton: true,
    },
    {
      name: "no judgment without extraction permission shows neither",
      judgments: [],
      onRetry: () => {},
      canExtract: false,
      expectGuidance: false,
      expectButton: false,
    },
    {
      name: "no judgment without a retry handler shows neither",
      judgments: [],
      onRetry: undefined,
      canExtract: true,
      expectGuidance: false,
      expectButton: false,
    },
  ])(
    "$name",
    ({ judgments, onRetry, canExtract, expectGuidance, expectButton }) => {
      const markup = renderToStaticMarkup(
        <DocumentJudgmentList
          judgments={judgments}
          canConfirm={false}
          onConfirm={() => {}}
          onRetry={onRetry}
          canExtract={canExtract}
          extractionBlockedMessage="extraction blocked"
        />,
      );
      expect(markup.includes(guidanceLead)).toBe(expectGuidance);
      expect(markup.includes(guidance)).toBe(expectGuidance);
      const retryButtons =
        markup.match(/<button[^>]*>再度抽出<\/button>/g) ?? [];
      expect(retryButtons.length).toBe(expectButton ? 1 : 0);
    },
  );
});
