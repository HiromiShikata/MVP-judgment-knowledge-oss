import { useEffect, useState } from "react";
import { loginPathFor } from "../../shared/loginPath";
import type { Session } from "../../shared/session";
import {
  type ApiFailure,
  apiFailureMessage,
  readApiFailure,
} from "./apiFailure";

export type { Session };

export function redirectUnauthorized(status: number): boolean {
  if (status !== 401) return false;
  if (typeof window !== "undefined")
    window.location.href = loginPathFor(
      window.location.pathname,
      window.location.search,
    );
  return true;
}

export async function updateSessionTenant(tenantId: string): Promise<void> {
  await fetch("/api/session/tenant", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ tenantId }),
  });
  window.location.reload();
}

export async function deleteSession(): Promise<void> {
  await fetch("/api/session", { method: "DELETE" });
}

export async function createDocument(
  body: FormData | string,
): Promise<{ ok: boolean; status: number; id?: string; message: string }> {
  const response = await fetch("/api/documents", {
    method: "POST",
    headers:
      body instanceof FormData
        ? undefined
        : { "content-type": "application/json" },
    body,
  });
  if (redirectUnauthorized(response.status))
    return { ok: false, status: response.status, message: "" };
  const result = (await response.json().catch(() => ({}))) as {
    error?: string;
    id?: string;
  };
  return {
    id: result.id,
    ok: response.ok,
    status: response.status,
    message: apiFailureMessage(
      response.status,
      result.error,
      response.ok ? "保存しました" : "登録に失敗しました",
    ),
  };
}

export async function fetchAttachmentRows(url: string): Promise<string[][]> {
  const response = await fetch(url, { credentials: "same-origin" });
  const text = await response.text();
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        value += '"';
        index += 1;
      } else if (character === '"') quoted = false;
      else value += character;
    } else if (character === '"' && value === "") quoted = true;
    else if (character === ",") {
      row.push(value);
      value = "";
    } else if (character === "\n") {
      row.push(value.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      value = "";
    } else value += character;
  }
  if (value !== "" || row.length) {
    row.push(value.replace(/\r$/, ""));
    rows.push(row);
  }
  return rows.filter((current) => current.some((cell) => cell !== ""));
}

export async function deleteAttachment(url: string): Promise<boolean> {
  const response = await fetch(url, { method: "DELETE" });
  return response.ok;
}

export function useAttachmentRows(
  attachments: { id: string; kind: string; url: string }[],
): Record<string, string[][] | null> {
  const [rowsById, setRowsById] = useState<Record<string, string[][] | null>>(
    {},
  );
  const attachmentKey = attachments
    .map(
      (attachment) => `${attachment.id}:${attachment.url}:${attachment.kind}`,
    )
    .join("|");
  useEffect(() => {
    let active = true;
    const csvAttachments = attachments.filter(
      (attachment) => attachment.kind !== "image",
    );
    setRowsById({});
    csvAttachments.forEach((attachment) => {
      void fetchAttachmentRows(attachment.url)
        .then((rows) => {
          if (active)
            setRowsById((current) => ({ ...current, [attachment.id]: rows }));
        })
        .catch(() => undefined);
    });
    return () => {
      active = false;
    };
  }, [attachmentKey]);
  return rowsById;
}

export function useApi<T>(
  path: string,
  fallback: T,
): {
  data: T;
  loading: boolean;
  error: boolean;
  failure: ApiFailure | null;
} {
  const [data, setData] = useState(fallback);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  useEffect(() => {
    let active = true;
    let redirected = false;
    setLoading(true);
    setError(false);
    fetch(path)
      .then(async (response) => {
        if (redirectUnauthorized(response.status)) {
          redirected = true;
          return;
        }
        if (!response.ok) {
          const next = await readApiFailure(response, "読み込みに失敗しました");
          if (active) {
            setFailure(next);
            setError(true);
          }
          return;
        }
        const value = (await response.json()) as T;
        if (active) {
          setData(value);
          setFailure(null);
        }
      })
      .catch(() => {
        if (active && !redirected) {
          setError(true);
          setFailure({ status: 0, message: "読み込みに失敗しました" });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [path]);
  return { data, loading, error, failure };
}
