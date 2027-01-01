import { ContactLine } from "../../../../adapter/presentation/ContactLine";
import { Button, Card } from "../../../../adapter/presentation/ui";
import type { SignupPlan } from "../../domain/signupTypes";

const yen = (amount: number) => `¥${amount.toLocaleString("ja-JP")}`;
const count = (amount: number) => amount.toLocaleString("ja-JP");

export function SignupConfirmation({
  plan,
  contactEmail,
  submitting,
  error,
  onStart,
}: {
  plan: SignupPlan;
  contactEmail: string | null;
  submitting: boolean;
  error: string | null;
  onStart: () => void;
}) {
  return (
    <Card className="signup-confirmation">
      <h1 className="page-title">契約内容の確認</h1>
      {error !== null && (
        <div role="alert" className="alert">
          {error}
        </div>
      )}
      <dl className="confirm-facts">
        <dt>プラン</dt>
        <dd>{plan.name}</dd>
        <dt>利用者数</dt>
        <dd>{plan.userLimit} 人</dd>
        <dt>AI への相談（1 か月）</dt>
        <dd>{count(plan.consultationLimitPerPeriod)} 回</dd>
        <dt>資料の取り込み（1 か月）</dt>
        <dd>{count(plan.documentExtractionLimitPerPeriod)} 回</dd>
        <dt>税込の総額（1 か月）</dt>
        <dd>{yen(plan.priceTaxIncludedYen)}</dd>
        <dt>税抜の額（1 か月）</dt>
        <dd>{yen(plan.priceTaxExcludedYen)}</dd>
        <dt>支払いの時期と方法</dt>
        <dd>
          利用の開始の前に、毎月、クレジットカードで支払います。カード情報は決済サービス
          Stripe が扱い、本サービスには保存しません。
        </dd>
        <dt>提供の開始</dt>
        <dd>支払いが確認された後、すぐに利用を始められます。</dd>
        <dt>契約期間と自動更新</dt>
        <dd>
          支払いの完了で利用登録が完了し、その日から契約期間が始まります。 1
          か月ごとの契約で、解約するまで自動的に更新されます。
        </dd>
        <dt>解約</dt>
        <dd>
          契約の画面の「支払いと契約を管理・解約」から、決済サービスの画面で解約できます。解約すると自動更新が止まり、支払い済みの期間の末まで使えます。
        </dd>
        <dt>返金</dt>
        <dd>支払い済みの料金の返金はありません。</dd>
      </dl>
      <Button
        type="button"
        className="primary signup-main-button"
        disabled={submitting}
        onClick={onStart}
      >
        支払いに進む
      </Button>
      <ContactLine email={contactEmail} />
    </Card>
  );
}
