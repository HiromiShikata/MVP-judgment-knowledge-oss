import { describe, expect, it } from "vitest";
import { createInMemoryDependencies } from "../../../adapter/repository/createInMemoryDependencies.js";
import { InMemoryClock } from "../../../adapter/repository/InMemoryClock.js";
import { InMemoryConsultationAttachmentRepository } from "../../../adapter/repository/InMemoryConsultationAttachmentRepository.js";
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

describe("runTenantLifecycle consultation attachments", () => {
  const attachmentOf = (id: string, tenantId: string) => ({
    id,
    tenantId,
    consultationId: `consultation-${id}`,
    judgmentCaseId: null,
    kind: "csv" as const,
    fileName: `架空工房-${id}.csv`,
    mediaType: "text/csv",
    byteSize: 1,
    storageKey: `attachments/${tenantId}/${id}`,
    createdAt: "2026-01-05T00:00:00.000Z",
  });

  const runAttachmentLifecycle = async ({
    subscription,
    deletionEnabled,
    failingKey,
  }: {
    subscription: TenantSubscription;
    deletionEnabled: boolean;
    failingKey: string | null;
  }) => {
    const log: string[] = [];
    const attachments = new InMemoryConsultationAttachmentRepository([
      attachmentOf("attachment-1", "tenant-1"),
      attachmentOf("attachment-2", "tenant-1"),
      attachmentOf("attachment-3", "tenant-2"),
    ]);
    const subscriptionRepository = new InMemoryTenantSubscriptionRepository([
      subscription,
    ]);
    const defaults = createInMemoryDependencies();
    const dependencies = createInMemoryDependencies({
      clock: new InMemoryClock(NOW),
      tenantSubscriptionRepository: subscriptionRepository,
      documents: [documentOf("document-1", "tenant-1")],
      consultationAttachmentRepository: attachments,
      tenantData: {
        exportAll: async () => ({}),
        deleteAll: async () => {
          log.push(
            `d1 batch rows=${(await attachments.listByTenant("tenant-1")).length}`,
          );
        },
      },
      fileStorage: {
        getFile: async () => null,
        putFile: async () => undefined,
        deleteFile: async (key: string) => {
          if (key === failingKey) throw new Error("r2 delete failed");
          log.push(
            `r2 ${key} rows=${(await attachments.listByTenant("tenant-1")).length}`,
          );
        },
      },
      paidSaas: {
        ...defaults.paidSaas,
        tenantDataDeletionEnabled: deletionEnabled,
      },
    });
    let error: unknown = null;
    try {
      await runTenantLifecycle(dependencies);
    } catch (caught) {
      error = caught;
    }
    return {
      log,
      error,
      rowsLeft: (await attachments.listByTenant("tenant-1")).length,
      otherTenantRowsLeft: (await attachments.listByTenant("tenant-2")).length,
      subscriptionKept:
        (await subscriptionRepository.findTenantSubscription("tenant-1")) !==
        null,
    };
  };

  const dueSubscription = subscriptionOf({
    status: "ended",
    endedAt: daysBefore(90),
  });

  it.each([
    {
      name: "a due tenant's attachment files are deleted before its attachment rows, document files and D1 rows",
      subscription: dueSubscription,
      deletionEnabled: true,
      failingKey: null,
      expectedLog: [
        "r2 attachments/tenant-1/attachment-1 rows=2",
        "r2 attachments/tenant-1/attachment-2 rows=2",
        "r2 document-1 rows=2",
        "d1 batch rows=0",
      ],
      expectedRowsLeft: 0,
      expectedSubscriptionKept: false,
      expectError: false,
    },
    {
      name: "nothing is deleted while the deletion flag is off",
      subscription: dueSubscription,
      deletionEnabled: false,
      failingKey: null,
      expectedLog: [],
      expectedRowsLeft: 2,
      expectedSubscriptionKept: true,
      expectError: false,
    },
    {
      name: "nothing is deleted one second before the deletion date",
      subscription: subscriptionOf({
        status: "ended",
        endedAt: daysBefore(90, 1000),
      }),
      deletionEnabled: true,
      failingKey: null,
      expectedLog: [],
      expectedRowsLeft: 2,
      expectedSubscriptionKept: true,
      expectError: false,
    },
    {
      name: "a failed attachment file delete keeps the rows and the subscription for the next run and reports the error",
      subscription: dueSubscription,
      deletionEnabled: true,
      failingKey: "attachments/tenant-1/attachment-1",
      expectedLog: [],
      expectedRowsLeft: 2,
      expectedSubscriptionKept: true,
      expectError: true,
    },
  ])(
    "$name",
    async ({
      subscription,
      deletionEnabled,
      failingKey,
      expectedLog,
      expectedRowsLeft,
      expectedSubscriptionKept,
      expectError,
    }) => {
      const result = await runAttachmentLifecycle({
        subscription,
        deletionEnabled,
        failingKey,
      });
      expect(result.log).toEqual(expectedLog);
      expect(result.rowsLeft).toBe(expectedRowsLeft);
      expect(result.otherTenantRowsLeft).toBe(1);
      expect(result.subscriptionKept).toBe(expectedSubscriptionKept);
      expect(result.error instanceof AggregateError).toBe(expectError);
    },
  );
});
