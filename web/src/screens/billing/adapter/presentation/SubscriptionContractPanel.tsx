import { ContactLine } from "../../../../adapter/presentation/ContactLine";
import { UsageLimitMeter } from "../../../usage/adapter/presentation/UsageLimitMeter";
import {
  type ContractNotice,
  contractFactRows,
  type SubscriptionContractModel,
} from "../../domain/subscriptionContract";
import "./SubscriptionContractPanel.css";

export type SubscriptionContractPanelProps = {
  model: SubscriptionContractModel;
  contactEmail: string | null;
  busy: boolean;
  actionError: string | null;
  onCheckout: () => void;
  onOpenPortal: () => void;
  onOpenInvoice: () => void;
};

const NOTICE_TEXT: Record<
  Exclude<ContractNotice, null>,
  { title: string; body: string }
> = {
  paymentRequired: {
    title: "支払いが必要です",
    body: "支払いが終わるまで、業務の操作はできません。",
  },
  paymentFailed: {
    title: "お支払いに失敗しました",
    body: "支払い方法を更新すると、業務を再開できます。",
  },
  exportOnly: {
    title: "契約が終了しました",
    body: "データの閲覧と書き出しだけができます。",
  },
  deleted: {
    title: "データは削除されました",
    body: "この契約のデータは残っていません。",
  },
};

export function SubscriptionContractPanel({
  model,
  contactEmail,
  busy,
  actionError,
  onCheckout,
  onOpenPortal,
  onOpenInvoice,
}: SubscriptionContractPanelProps) {
  const notice = model.notice === null ? null : NOTICE_TEXT[model.notice];
  return (
    <section className="billing-contract" aria-label="契約">
      {notice !== null && (
        <section className="billing-notice" role="alert">
          <h3>{notice.title}</h3>
          <p>{notice.body}</p>
        </section>
      )}
      <dl className="billing-facts">
        {contractFactRows(model).map((row) => (
          <div className="billing-fact" key={row.label}>
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
      <section className="billing-usage" aria-labelledby="usage-heading">
        <h3 id="usage-heading" className="billing-heading">
          利用量
        </h3>
        {model.meter.length === 0 ? (
          <p>プランを選ぶと、利用者数と利用量の上限が表示されます。</p>
        ) : (
          <UsageLimitMeter items={model.meter} />
        )}
      </section>
      <div className="billing-actions">
        {model.canChoosePlan && (
          <a className="button primary" href="/signup/plan">
            プランを選ぶ
          </a>
        )}
        {model.canCheckout && (
          <button
            type="button"
            className="button primary"
            onClick={onCheckout}
            disabled={busy}
          >
            カードで支払う
          </button>
        )}
        {model.canOpenInvoice && (
          <button
            type="button"
            className="button primary"
            onClick={onOpenInvoice}
            disabled={busy}
          >
            未払いの請求書を支払う
          </button>
        )}
        {model.canOpenInvoice && model.canOpenPortal && (
          <button
            type="button"
            className="button"
            onClick={onOpenPortal}
            disabled={busy}
          >
            支払いカードを変更する
          </button>
        )}
        {model.canOpenPortal && (
          <button
            type="button"
            className="button"
            onClick={onOpenPortal}
            disabled={busy}
          >
            支払いと契約を管理・解約
          </button>
        )}
      </div>
      {model.canOpenPortal && (
        <p className="billing-cancel-note">
          解約は「支払いと契約を管理・解約」から、決済サービスの画面で行えます。解約しても、支払い済みの期間の末まで使えます。
        </p>
      )}
      <ContactLine email={contactEmail} />
      {actionError !== null && (
        <p role="alert" className="billing-error">
          {actionError}
        </p>
      )}
    </section>
  );
}
