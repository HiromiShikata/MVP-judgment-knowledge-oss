import { JudgmentCaseContent } from "./judgmentCaseContent";
import { Button, Card } from "./ui";

const extractionGuidance =
  "資料から判断を取り出せませんでした。もう一度抽出するか、判断が書かれた別の資料を登録してください。文字が画像になっている PDF と、書体を埋め込んでいない PDF は、文字を読み取れないことがあります。その場合は、書体を埋め込んだ PDF か、Web ページの URL を登録してください。";

export type DocumentJudgment = {
  id: string;
  situation: string;
  decision: string;
  reason: string;
  criteria?: ({ id: string; name: string } | string)[];
  deciders: { name: string; organizationName: string }[];
  citation: { quote: string } | null;
};
export function DocumentJudgmentList({
  judgments,
  canConfirm,
  onConfirm,
  onRetry,
  canExtract = true,
  extractionBlockedMessage,
}: {
  judgments: DocumentJudgment[];
  canConfirm: boolean;
  onConfirm: () => void;
  onRetry?: () => void;
  canExtract?: boolean;
  extractionBlockedMessage?: string;
}) {
  return (
    <div className="cards" data-testid="document-judgment-list">
      {judgments.map((judgment) => (
        <Card key={judgment.id}>
          <dl className="dl">
            <JudgmentCaseContent
              situation={judgment.situation}
              decision={judgment.decision}
              reason={judgment.reason}
              deciders={judgment.deciders}
            />
            <dt>判断軸</dt>
            <dd>
              {judgment.criteria?.length ? (
                <div className="badges">
                  {judgment.criteria.map((criterion) => (
                    <span
                      className="badge b-crit"
                      key={
                        typeof criterion === "string" ? criterion : criterion.id
                      }
                    >
                      {typeof criterion === "string"
                        ? criterion
                        : criterion.name}
                    </span>
                  ))}
                </div>
              ) : (
                "—"
              )}
            </dd>
            <dt>原文の引用</dt>
            <dd>
              <blockquote className="quote">
                {judgment.citation?.quote}
              </blockquote>
            </dd>
          </dl>
        </Card>
      ))}
      {onRetry && canExtract && (
        <div>
          {judgments.length === 0 && <p>{extractionGuidance}</p>}
          <Button onClick={onRetry}>再度抽出</Button>
        </div>
      )}
      {onRetry && !canExtract && extractionBlockedMessage && (
        <p role="alert">{extractionBlockedMessage}</p>
      )}
      {canConfirm && !onRetry && (
        <div className="actions">
          <Button onClick={onConfirm}>確認済みにする</Button>
        </div>
      )}
    </div>
  );
}
