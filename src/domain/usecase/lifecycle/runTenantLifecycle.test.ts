import { describe, expect, it } from "vitest";
import { createInMemoryDependencies } from "../../../adapter/repository/createInMemoryDependencies.js";
import { InMemoryClock } from "../../../adapter/repository/InMemoryClock.js";
import { InMemoryFileStorage } from "../../../adapter/repository/InMemoryFileStorage.js";
import { InMemoryTenantSubscriptionRepository } from "../../../adapter/repository/InMemoryTenantSubscriptionRepository.js";
import type { Document } from "../../entity/Document.js";
import type { TenantSubscription } from "../../entity/TenantSubscription.js";
import type { AppDependencies } from "../adapter-interface/ports.js";
import type { TenantDataPort } from "../adapter-interface/repository/TenantDataRepository.js";
import { runTenantLifecycle } from "./runTenantLifecycle.js";

const NOW = new Date("2027-03-01T00:00:00.000Z");
const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;
const daysBefore = (days: number, offsetMilliseconds = 0): Date =>
  new Date(NOW.getTime() - days * DAY_IN_MILLISECONDS + offsetMilliseconds);

const subscriptionOf = (
  overrides: Partial<TenantSubscription>,
): TenantSubscription => ({
  tenantId: "tenant-1",
  planCode: "standard",
  status: "active",
  stripeCustomerId: "cus_1",
  stripeSubscriptionId: "sub_1",
  currentPeriodStart: daysBefore(60),
  currentPeriodEnd: daysBefore(-30),
  cancelAtPeriodEnd: false,
  startedAt: daysBefore(120),
  endedAt: null,
  dataDeletedAt: null,
  ...overrides,
});

const documentOf = (id: string, tenantId: string): Document => ({
  id,
  tenantId,
  title: `Document ${id}`,
  kind: "pdf",
  url: null,
  pageCount: 1,
  status: "registered",
});

const runWith = async (
  subscriptions: TenantSubscription[],
  deletionEnabled: boolean,
  overrides: Partial<AppDependencies> = {},
) => {
  const subscriptionRepository = new InMemoryTenantSubscriptionRepository(
    subscriptions,
  );
  const deletedTenantIds: string[] = [];
  const tenantData: TenantDataPort = {
    exportAll: async () => ({}),
    deleteAll: async (tenantId: string) => {
      deletedTenantIds.push(tenantId);
    },
  };
  const defaults = createInMemoryDependencies();
  const dependencies = createInMemoryDependencies({
    clock: new InMemoryClock(NOW),
    tenantSubscriptionRepository: subscriptionRepository,
    tenantData,
    documents: [documentOf("document-1", "tenant-1")],
    fileStorage: new InMemoryFileStorage(
      new Map([["document-1", new Uint8Array([1])]]),
    ),
    paidSaas: {
      ...defaults.paidSaas,
      tenantDataDeletionEnabled: deletionEnabled,
    },
    ...overrides,
  });
  await runTenantLifecycle(dependencies);
  return {
    subscription:
      await subscriptionRepository.findTenantSubscription("tenant-1"),
    deletedTenantIds,
  };
};

describe("runTenantLifecycle", () => {
  it.each([
    {
      name: "an active tenant that is not cancelling is never touched",
      subscription: subscriptionOf({}),
      deletionEnabled: true,
      expectedStatus: "active",
      expectedDeleted: false,
    },
    {
      name: "a cancelling tenant whose period has not ended is never touched",
      subscription: subscriptionOf({
        cancelAtPeriodEnd: true,
        currentPeriodEnd: daysBefore(-1),
      }),
      deletionEnabled: true,
      expectedStatus: "active",
      expectedDeleted: false,
    },
    {
      name: "a cancelling tenant whose period has ended becomes ended, and its data is kept while deletion is disabled",
      subscription: subscriptionOf({
        cancelAtPeriodEnd: true,
        currentPeriodEnd: daysBefore(1),
      }),
      deletionEnabled: false,
      expectedStatus: "ended",
      expectedDeleted: false,
    },
    {
      name: "an ended tenant one second before its deletion date is not deleted",
      subscription: subscriptionOf({
        status: "ended",
        endedAt: daysBefore(90, 1000),
      }),
      deletionEnabled: true,
      expectedStatus: "ended",
      expectedDeleted: false,
    },
    {
      name: "an ended tenant on its deletion date is deleted",
      subscription: subscriptionOf({
        status: "ended",
        endedAt: daysBefore(90),
      }),
      deletionEnabled: true,
      expectedStatus: "ended",
      expectedDeleted: true,
    },
    {
      name: "a cancelling tenant whose period ended 90 days ago becomes ended and is deleted in the same run",
      subscription: subscriptionOf({
        cancelAtPeriodEnd: true,
        currentPeriodEnd: daysBefore(90),
      }),
      deletionEnabled: true,
      expectedStatus: "ended",
      expectedDeleted: true,
    },
    {
      name: "a cancelling tenant with a failed payment whose period ended 10 days ago becomes ended and is not deleted yet",
      subscription: subscriptionOf({
        status: "paymentFailed",
        cancelAtPeriodEnd: true,
        currentPeriodEnd: daysBefore(10),
      }),
      deletionEnabled: true,
      expectedStatus: "ended",
      expectedDeleted: false,
    },
    {
      name: "a tenant whose data was already deleted is left as it is",
      subscription: subscriptionOf({
        status: "ended",
        endedAt: daysBefore(200),
        dataDeletedAt: daysBefore(100),
      }),
      deletionEnabled: true,
      expectedStatus: "ended",
      expectedDeleted: false,
    },
  ])(
    "$name",
    async ({
      subscription,
      deletionEnabled,
      expectedStatus,
      expectedDeleted,
    }) => {
      const { subscription: after, deletedTenantIds } = await runWith(
        [subscription],
        deletionEnabled,
      );
      expect(deletedTenantIds).toEqual(expectedDeleted ? ["tenant-1"] : []);
      if (expectedDeleted) {
        expect(after).toBeNull();
        return;
      }
      expect(after?.status).toBe(expectedStatus);
      expect(after?.dataDeletedAt).toEqual(subscription.dataDeletedAt);
    },
  );

  it("deletes the R2 files before the D1 rows", async () => {
    const log: string[] = [];
    const subscriptionRepository = new InMemoryTenantSubscriptionRepository([
      subscriptionOf({ status: "ended", endedAt: daysBefore(90) }),
    ]);
    const dependencies = createInMemoryDependencies({
      clock: new InMemoryClock(NOW),
      tenantSubscriptionRepository: subscriptionRepository,
      documents: [
        documentOf("document-1", "tenant-1"),
        documentOf("document-2", "tenant-1"),
      ],
      tenantData: {
        exportAll: async () => ({}),
        deleteAll: async () => {
          log.push("d1 batch");
        },
      },
      fileStorage: {
        getFile: async () => null,
        putFile: async () => undefined,
        deleteFile: async (key: string) => {
          log.push(`r2 ${key}`);
        },
      },
      paidSaas: {
        ...createInMemoryDependencies().paidSaas,
        productName: "判断ナレッジ",
        tenantDataDeletionEnabled: true,
      },
    });
    await runTenantLifecycle(dependencies);
    expect(log).toEqual(["r2 document-1", "r2 document-2", "d1 batch"]);
  });

  it("keeps deleting the other tenants after one tenant fails, and throws every failure together at the end", async () => {
    const subscriptionRepository = new InMemoryTenantSubscriptionRepository([
      subscriptionOf({
        tenantId: "tenant-1",
        status: "ended",
        endedAt: daysBefore(90),
      }),
      subscriptionOf({
        tenantId: "tenant-2",
        status: "ended",
        endedAt: daysBefore(90),
      }),
    ]);
    const deletedTenantIds: string[] = [];
    const dependencies = createInMemoryDependencies({
      clock: new InMemoryClock(NOW),
      tenantSubscriptionRepository: subscriptionRepository,
      tenantData: {
        exportAll: async () => ({}),
        deleteAll: async (tenantId: string) => {
          if (tenantId === "tenant-1") throw new Error("d1 failed");
          deletedTenantIds.push(tenantId);
        },
      },
      paidSaas: {
        ...createInMemoryDependencies().paidSaas,
        productName: "判断ナレッジ",
        tenantDataDeletionEnabled: true,
      },
    });
    const failure = await runTenantLifecycle(dependencies).catch(
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(AggregateError);
    expect((failure as AggregateError).errors).toHaveLength(1);
    expect(deletedTenantIds).toEqual(["tenant-2"]);
    expect(
      await subscriptionRepository.findTenantSubscription("tenant-2"),
    ).toBeNull();
    expect(
      (await subscriptionRepository.findTenantSubscription("tenant-1"))
        ?.dataDeletedAt,
    ).toBeNull();
  });
});
