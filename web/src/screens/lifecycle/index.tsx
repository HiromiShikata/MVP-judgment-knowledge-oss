import { ApiFailureNotice } from "../../adapter/presentation/ApiFailureNotice";
import { Page } from "../../adapter/presentation/layout";
import { useCanManageContract } from "../../adapter/presentation/sessionPermissions";
import { TenantExportView } from "./adapter/presentation/TenantExportView";
import { useTenantExportData } from "./adapter/repository/useTenantExportData";

export function TenantExportPage() {
  const { documents, deletionDate, loading, failure } = useTenantExportData();
  const canManageContract = useCanManageContract();
  return (
    <Page title="データの書き出し">
      {failure !== null && (
        <ApiFailureNotice
          failure={failure}
          canManageContract={canManageContract}
        />
      )}
      <TenantExportView
        documents={documents}
        deletionDate={deletionDate}
        loading={loading}
      />
    </Page>
  );
}
