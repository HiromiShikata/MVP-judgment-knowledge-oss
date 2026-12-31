import { Link } from "react-router-dom";
import { Button } from "./ui";

export function DocumentExtractionControl({
  status,
  stale = false,
  emptyReview = false,
  pending,
  documentId,
  onExtract,
  canExtract = true,
  extractionBlockedMessage,
}: {
  status: string;
  stale?: boolean;
  emptyReview?: boolean;
  pending: boolean;
  documentId: string;
  onExtract: () => void;
  canExtract?: boolean;
  extractionBlockedMessage?: string;
}) {
  return (
    <div className="document-extraction-control">
      <span className="status-badge">
        {status === "extracted"
          ? "抽出済み"
          : status === "review"
            ? "確認待ち"
            : status === "failed"
              ? "抽出に失敗"
              : status === "extracting"
                ? "判断を抽出しています"
                : "登録済み"}
      </span>
      {!canExtract && extractionBlockedMessage && (
        <p role="alert">{extractionBlockedMessage}</p>
      )}
      {canExtract &&
        (status === "registered" ||
          status === "failed" ||
          (status === "extracting" && stale) ||
          (status === "review" && emptyReview)) && (
          <Button disabled={pending} onClick={onExtract}>
            {status === "registered" ? "判断を抽出" : "再度抽出"}
          </Button>
        )}
      {pending && !stale && <span>判断を抽出しています</span>}
      {(status === "review" || status === "extracted") && (
        <Link
          className="btn"
          to={`/documents/${encodeURIComponent(documentId)}`}
        >
          判断を見る
        </Link>
      )}
    </div>
  );
}
