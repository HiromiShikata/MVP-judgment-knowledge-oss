import type { AuditLogScreenState } from "../../domain/auditLog";
import "./AuditLogPanel.css";

export type AuditLogPanelProps = {
  state: AuditLogScreenState;
  onLoadMore: () => void;
};

const dateTimeFormat = new Intl.DateTimeFormat("ja-JP", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

export function AuditLogPanel({ state, onLoadMore }: AuditLogPanelProps) {
  if (state.kind === "loading") return <p role="status">読み込み中です。</p>;
  if (state.kind === "forbidden")
    return <p role="alert">監査ログを見る権限がありません。</p>;
  if (state.kind === "error") return <p role="alert">{state.message}</p>;
  if (state.rows.length === 0)
    return <p role="status">監査ログはまだありません。</p>;
  return (
    <div className="audit-log">
      <table className="audit-log-table">
        <thead>
          <tr>
            <th scope="col">日時</th>
            <th scope="col">操作</th>
            <th scope="col">操作した人</th>
            <th scope="col">対象</th>
            <th scope="col">接続元</th>
          </tr>
        </thead>
        <tbody>
          {state.rows.map((row) => (
            <tr key={row.id}>
              <td data-label="日時">
                <time dateTime={row.occurredAt}>
                  {dateTimeFormat.format(new Date(row.occurredAt))}
                </time>
              </td>
              <td data-label="操作">{row.actionLabel}</td>
              <td data-label="操作した人">{row.actorLabel}</td>
              <td data-label="対象">
                {row.targetLabel}
                {row.targetName !== null && (
                  <span className="audit-log-target-name">
                    {row.targetName}
                  </span>
                )}
                {row.targetId !== null && (
                  <span className="audit-log-target-id">{row.targetId}</span>
                )}
              </td>
              <td data-label="接続元">{row.ipAddress ?? "-"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {state.loadMoreError !== null && (
        <p role="alert">{state.loadMoreError}</p>
      )}
      {state.loadingMore && <p role="status">読み込み中です。</p>}
      {state.hasMore && (
        <button
          type="button"
          className="button audit-log-more"
          disabled={state.loadingMore}
          onClick={onLoadMore}
        >
          さらに読み込む
        </button>
      )}
    </div>
  );
}
