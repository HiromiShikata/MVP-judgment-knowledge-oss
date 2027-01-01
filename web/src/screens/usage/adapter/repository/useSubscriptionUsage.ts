import type { ApiFailure } from "../../../../adapter/repository/apiFailure";
import { useApi } from "../../../../adapter/repository/useApi";
import type { SubscriptionView } from "../../../billing/domain/subscriptionContract";

export function useSubscriptionUsage(): {
  view: SubscriptionView | null;
  loading: boolean;
  failure: ApiFailure | null;
} {
  const result = useApi<SubscriptionView | null>("/api/subscription", null);
  return {
    view: result.loading || result.failure !== null ? null : result.data,
    loading: result.loading,
    failure: result.failure,
  };
}
