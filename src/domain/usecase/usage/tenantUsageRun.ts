import type { AppDependencies } from "../adapter-interface/ports.js";
import type { TenantUsageKind } from "../adapter-interface/repository/TenantUsageRepository.js";
import { tenantContractLimitFind } from "./tenantContractLimitFind.js";
import { UsageLimitError } from "./UsageLimitError.js";

export const tenantUsageRun = async <T>(
  dependencies: AppDependencies,
  tenantId: string,
  kind: TenantUsageKind,
  call: () => Promise<T>,
  succeeded: (result: T) => boolean = () => true,
): Promise<T> => {
  const contract = await tenantContractLimitFind(dependencies, tenantId);
  if (contract === null) return call();
  const limit =
    kind === "consultation"
      ? contract.plan.consultationLimitPerPeriod
      : contract.plan.documentExtractionLimitPerPeriod;
  const periodStart = contract.periodStart;
  const reserved = await dependencies.tenantUsageRepository.incrementIfBelow({
    tenantId,
    periodStart,
    kind,
    limit,
  });
  if (!reserved) throw new UsageLimitError(kind, limit, contract.periodEnd);
  let result: T;
  try {
    result = await call();
  } catch (error) {
    try {
      await dependencies.tenantUsageRepository.decrement({
        tenantId,
        periodStart,
        kind,
      });
    } catch (releaseError) {
      console.error("Usage reservation release failed", releaseError);
    }
    throw error;
  }
  if (!succeeded(result))
    await dependencies.tenantUsageRepository.decrement({
      tenantId,
      periodStart,
      kind,
    });
  return result;
};
