import { Page } from "../../adapter/presentation/layout";
import { SubscriptionContractPanel } from "./adapter/presentation/SubscriptionContractPanel";
import { useSubscriptionContract } from "./adapter/repository/useSubscriptionContract";
import { subscriptionContractModel } from "./domain/subscriptionContract";

export function SubscriptionPage() {
  const contract = useSubscriptionContract();
  return (
    <Page title="契約">
      {contract.view !== null ? (
        <SubscriptionContractPanel
          model={subscriptionContractModel(contract.view)}
          contactEmail={contract.view.contactEmail}
          busy={contract.busy}
          actionError={contract.actionError}
          onCheckout={() => {
            const planCode = contract.view?.subscription?.planCode;
            if (planCode) void contract.startCheckout(planCode);
          }}
          onOpenPortal={() => void contract.openPortal()}
          onOpenInvoice={() => void contract.openInvoice()}
        />
      ) : (
        <p role={contract.loadError ? "alert" : "status"}>
          {contract.loadError ?? "読み込み中です。"}
        </p>
      )}
    </Page>
  );
}
