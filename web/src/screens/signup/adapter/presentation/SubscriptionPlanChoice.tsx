import { Button, Card } from "../../../../adapter/presentation/ui";
import type { SignupPlan } from "../../domain/signupTypes";

const yen = (amount: number) => `¥${amount.toLocaleString("ja-JP")}`;
const count = (amount: number) => amount.toLocaleString("ja-JP");

export function SubscriptionPlanChoice({
  plans,
  onChoose,
}: {
  plans: SignupPlan[];
  onChoose: (planCode: string) => void;
}) {
  return (
    <section className="plan-choice">
      <div className="plan-choice-frame">
        <h1 className="page-title">プランを選ぶ</h1>
        <ul className="plan-list">
          {plans.map((plan) => (
            <li key={plan.code}>
              <Card>
                <h2>{plan.name}</h2>
                <p>{plan.description}</p>
                <dl>
                  <dt>税込（月額）</dt>
                  <dd>{yen(plan.priceTaxIncludedYen)}</dd>
                  <dt>税抜</dt>
                  <dd>{yen(plan.priceTaxExcludedYen)}</dd>
                  <dt>利用者数</dt>
                  <dd>{count(plan.userLimit)} 人</dd>
                  <dt>AI への相談（1 か月）</dt>
                  <dd>{count(plan.consultationLimitPerPeriod)} 回</dd>
                  <dt>資料の取り込み（1 か月）</dt>
                  <dd>{count(plan.documentExtractionLimitPerPeriod)} 回</dd>
                </dl>
                <Button
                  type="button"
                  className="primary signup-main-button"
                  onClick={() => onChoose(plan.code)}
                >
                  {plan.name} を選ぶ
                </Button>
              </Card>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
