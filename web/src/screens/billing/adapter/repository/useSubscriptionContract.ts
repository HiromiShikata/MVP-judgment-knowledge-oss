import { useCallback, useEffect, useState } from "react";
import type { SubscriptionView } from "../../domain/subscriptionContract";

const LOAD_ERROR = "契約の情報を読み込めませんでした。";
const ACTION_ERROR = "操作に失敗しました。もう一度お試しください。";

const conflictMessage = (status: number) =>
  status === 409
    ? "今の契約の状態では、この操作はできません。"
    : status === 403
      ? "契約を管理する権限がありません。"
      : ACTION_ERROR;

export function useSubscriptionContract() {
  const [view, setView] = useState<SubscriptionView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/subscription")
      .then((response) =>
        response.ok
          ? (response.json() as Promise<SubscriptionView>)
          : Promise.reject(new Error(String(response.status))),
      )
      .then((value) => {
        if (active) setView(value);
      })
      .catch(() => {
        if (active) setLoadError(LOAD_ERROR);
      });
    return () => {
      active = false;
    };
  }, []);

  const redirectTo = useCallback(async (request: Promise<Response>) => {
    setBusy(true);
    setActionError(null);
    try {
      const response = await request;
      if (!response.ok) {
        setActionError(conflictMessage(response.status));
        return;
      }
      const body = (await response.json()) as { url: string };
      window.location.assign(body.url);
    } catch {
      setActionError(ACTION_ERROR);
    } finally {
      setBusy(false);
    }
  }, []);

  const startCheckout = useCallback(
    (planCode: string) =>
      redirectTo(
        fetch("/api/subscription/checkout-sessions", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ planCode }),
        }),
      ),
    [redirectTo],
  );

  const openPortal = useCallback(
    () =>
      redirectTo(
        fetch("/api/subscription/portal-sessions", { method: "POST" }),
      ),
    [redirectTo],
  );

  const openInvoice = useCallback(
    () =>
      redirectTo(fetch("/api/subscription/invoice-url", { method: "POST" })),
    [redirectTo],
  );

  return {
    view,
    loadError,
    busy,
    actionError,
    startCheckout,
    openPortal,
    openInvoice,
  };
}
