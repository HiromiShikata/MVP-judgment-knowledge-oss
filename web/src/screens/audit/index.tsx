import { FormResultNotice } from "../../adapter/presentation/FormResultNotice";
import { useCanManageContract } from "../../adapter/presentation/sessionPermissions";
import { paymentRequiredReason } from "../../adapter/repository/apiFailure";
import { AuditLogPanel } from "./adapter/presentation/AuditLogPanel";
import { useAuditLog } from "./adapter/repository/useAuditLog";

export function AuditLogPage() {
  const audit = useAuditLog();
  const canManageContract = useCanManageContract();
  return (
    <section className="page">
      <h1>監査ログ</h1>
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
    </section>
  );
}
