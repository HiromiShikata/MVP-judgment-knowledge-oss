import type { ApiFailure } from "../../../../adapter/repository/apiFailure";
import { useApi } from "../../../../adapter/repository/useApi";
import type { OriginalDocumentFile } from "../../domain/tenantExportDisplay";

export function useTenantExportData(): {
  documents: OriginalDocumentFile[];
  deletionDate: string | null;
  loading: boolean;
  failure: ApiFailure | null;
} {
  const documents = useApi<{ items: OriginalDocumentFile[] }>(
    "/api/documents",
    {
      items: [],
    },
  );
  const subscription = useApi<{ dataDeletionDate: string | null }>(
    "/api/subscription",
    { dataDeletionDate: null },
  );
  return {
    documents: documents.data.items,
    deletionDate: subscription.data.dataDeletionDate,
    loading: documents.loading || subscription.loading,
    failure: documents.failure ?? subscription.failure,
  };
}
