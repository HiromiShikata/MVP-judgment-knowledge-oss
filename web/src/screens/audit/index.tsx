import { FormResultNotice } from "../../adapter/presentation/FormResultNotice";
import { Page } from "../../adapter/presentation/layout";
import { useCanManageContract } from "../../adapter/presentation/sessionPermissions";
import { paymentRequiredReason } from "../../adapter/repository/apiFailure";
import { AuditLogPanel } from "./adapter/presentation/AuditLogPanel";
import { useAuditLog } from "./adapter/repository/useAuditLog";

export function AuditLogPage() {
  const audit = useAuditLog();
  const canManageContract = useCanManageContract();
  return (
    <Page title="監査ログ">
      {audit.paymentRequired ? (
        <FormResultNotice
          result={{
            kind: "failure",
            failure: { status: 402, message: paymentRequiredReason },
          }}
          canManageContract={canManageContract}
        />
      ) : (
        <AuditLogPanel state={audit.state} onLoadMore={audit.loadMore} />
      )}
    </Page>
  );
}
