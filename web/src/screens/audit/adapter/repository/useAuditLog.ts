import { useCallback, useEffect, useState } from "react";
import {
  AUDIT_LOG_PAGE_SIZE,
  type AuditLogEntryView,
  type AuditLogScreenState,
  auditLoadStatus,
  auditLogRowModel,
} from "../../domain/auditLog";

const LOAD_ERROR = "監査ログを読み込めませんでした。";
const MORE_ERROR = "続きを読み込めませんでした。もう一度お試しください。";

type PageResult =
  { ok: true; items: AuditLogEntryView[] } | { ok: false; status: number };

const fetchPage = async (
  query: Record<string, string>,
): Promise<PageResult> => {
  const params = new URLSearchParams({
    limit: String(AUDIT_LOG_PAGE_SIZE),
    ...query,
  });
  const response = await fetch(`/api/audit-log?${params.toString()}`);
  if (!response.ok) return { ok: false, status: response.status };
  const body = (await response.json()) as { items: AuditLogEntryView[] };
  return { ok: true, items: body.items };
};

export function useAuditLog(): {
  state: AuditLogScreenState;
  paymentRequired: boolean;
  loadMore: () => void;
} {
  const [entries, setEntries] = useState<AuditLogEntryView[]>([]);
  const [status, setStatus] = useState<
    "loading" | "forbidden" | "error" | "ready"
  >("loading");
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [paymentRequired, setPaymentRequired] = useState(false);

  useEffect(() => {
    let active = true;
    fetchPage({})
      .then((page) => {
        if (!active) return;
        if (!page.ok) {
          const failure = auditLoadStatus(page.status);
          setPaymentRequired(failure === "paymentRequired");
          setStatus(failure === "paymentRequired" ? "error" : failure);
          return;
        }
        setEntries(page.items);
        setHasMore(page.items.length === AUDIT_LOG_PAGE_SIZE);
        setStatus("ready");
      })
      .catch(() => {
        if (active) setStatus("error");
      });
    return () => {
      active = false;
    };
  }, []);

  const loadMore = useCallback(() => {
    const last = entries.at(-1);
    if (!last) return;
    setLoadingMore(true);
    setLoadMoreError(null);
    fetchPage({ before: last.occurredAt, beforeEntryId: last.id })
      .then((page) => {
        if (!page.ok) {
          setPaymentRequired(
            auditLoadStatus(page.status) === "paymentRequired",
          );
          setLoadMoreError(MORE_ERROR);
          return;
        }
        setEntries((current) => [...current, ...page.items]);
        setHasMore(page.items.length === AUDIT_LOG_PAGE_SIZE);
      })
      .catch(() => setLoadMoreError(MORE_ERROR))
      .finally(() => setLoadingMore(false));
  }, [entries]);

  const state: AuditLogScreenState =
    status === "loading"
      ? { kind: "loading" }
      : status === "forbidden"
        ? { kind: "forbidden" }
        : status === "error"
          ? { kind: "error", message: LOAD_ERROR }
          : {
              kind: "ready",
              rows: entries.map(auditLogRowModel),
              hasMore,
              loadingMore,
              loadMoreError,
            };

  return { state, paymentRequired, loadMore };
}
