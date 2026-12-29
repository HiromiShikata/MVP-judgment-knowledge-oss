import type { TenantSubscription } from "../../entity/TenantSubscription.js";
import { tenantDataDeletionDate } from "../../subscription/tenantDataDeletionDate.js";
import type { AppDependencies } from "../adapter-interface/ports.js";

const DOCUMENT_PAGE_SIZE = 200;

const isEndDue = (subscription: TenantSubscription, now: Date): boolean =>
  subscription.status !== "ended" &&
  subscription.dataDeletedAt === null &&
  subscription.cancelAtPeriodEnd &&
  subscription.currentPeriodEnd !== null &&
  now.getTime() >= subscription.currentPeriodEnd.getTime();

const isDeletionDue = (
  subscription: TenantSubscription,
  now: Date,
): boolean => {
  const deletionDate = tenantDataDeletionDate(subscription);
  return (
    subscription.status === "ended" &&
    subscription.dataDeletedAt === null &&
    deletionDate !== null &&
    now.getTime() >= deletionDate.getTime()
  );
};

const listAllDocumentIds = async (
  dependencies: AppDependencies,
  tenantId: string,
): Promise<string[]> => {
  const ids: string[] = [];
  for (let offset = 0; ; offset += DOCUMENT_PAGE_SIZE) {
    const page = await dependencies.documentRepository.listDocuments({
      tenantId,
      status: null,
      query: "",
      limit: DOCUMENT_PAGE_SIZE,
      offset,
    });
    ids.push(...page.items.map((document) => document.id));
    if (page.items.length === 0 || offset + DOCUMENT_PAGE_SIZE >= page.total)
      return ids;
  }
};

const deleteTenantData = async (
  dependencies: AppDependencies,
  subscription: TenantSubscription,
  now: Date,
): Promise<void> => {
  const documentIds = await listAllDocumentIds(
    dependencies,
    subscription.tenantId,
  );
  for (const documentId of documentIds)
    await dependencies.fileStorage.delete(documentId);
  await dependencies.tenantData.deleteAll(subscription.tenantId);
  await dependencies.tenantSubscriptionRepository.saveTenantSubscription({
    ...subscription,
    dataDeletedAt: now,
  });
};

export const runTenantLifecycle = async (
  dependencies: AppDependencies,
): Promise<void> => {
  const now = dependencies.clock.now();
  const subscriptions =
    await dependencies.tenantSubscriptionRepository.listTenantSubscriptions();
  const failures: unknown[] = [];
  let endedTenantCount = 0;
  let deletedTenantCount = 0;
  for (const subscription of subscriptions) {
    try {
      let current = subscription;
      if (isEndDue(current, now)) {
        current = {
          ...current,
          status: "ended",
          endedAt: current.currentPeriodEnd,
        };
        await dependencies.tenantSubscriptionRepository.saveTenantSubscription(
          current,
        );
        endedTenantCount += 1;
      }
      if (
        dependencies.paidSaas.tenantDataDeletionEnabled &&
        isDeletionDue(current, now)
      ) {
        await deleteTenantData(dependencies, current, now);
        deletedTenantCount += 1;
      }
    } catch (error) {
      failures.push(error);
    }
  }
  console.info(
    JSON.stringify({
      event: "runTenantLifecycle",
      endedTenantCount,
      deletedTenantCount,
      failedTenantCount: failures.length,
    }),
  );
  if (failures.length > 0)
    throw new AggregateError(
      failures,
      `Tenant lifecycle failed for ${failures.length} tenant(s)`,
    );
};
