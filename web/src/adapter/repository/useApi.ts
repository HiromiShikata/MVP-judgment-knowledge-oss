import { useEffect, useState } from "react";
import { type ApiFailure, readApiFailure } from "./apiFailure";

export function useApi<T>(
  path: string,
  fallback: T,
): { data: T; loading: boolean; failure: ApiFailure | null } {
  const [data, setData] = useState(fallback);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  useEffect(() => {
    let active = true;
    fetch(path)
      .then(async (response) => {
        if (!response.ok) {
          const next = await readApiFailure(response, "読み込みに失敗しました");
          if (active) setFailure(next);
          return;
        }
        const value = (await response.json()) as T;
        if (active) {
          setData(value);
          setFailure(null);
        }
      })
      .catch(() => {
        if (active)
          setFailure({ status: 0, message: "読み込みに失敗しました" });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [path]);
  return { data, loading, failure };
}
