import { ApiFailureNotice } from "../../adapter/presentation/ApiFailureNotice";
import { Page } from "../../adapter/presentation/layout";
import { useCanManageContract } from "../../adapter/presentation/sessionPermissions";
import { subscriptionContractModel } from "../billing/domain/subscriptionContract";
import { UsageSummary } from "./adapter/presentation/UsageSummary";
import { useSubscriptionUsage } from "./adapter/repository/useSubscriptionUsage";
import { usagePeriodLabel } from "./domain/usagePeriodLabel";

export function UsagePage() {
  const { view, loading, failure } = useSubscriptionUsage();
  const canManageContract = useCanManageContract();
  return (
    <Page title="利用量">
      {loading && <p role="status">読み込み中</p>}
      {failure !== null && (
        <ApiFailureNotice
          failure={failure}
          canManageContract={canManageContract}
        />
      )}
      {view !== null && (
        <UsageSummary
          periodLabel={usagePeriodLabel(view.usage.periodStart)}
          items={subscriptionContractModel(view).meter}
        />
      )}
    </Page>
  );
}
