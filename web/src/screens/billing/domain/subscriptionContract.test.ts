import { describe, expect, it } from "vitest";
import {
  contractFactRows,
  type SubscriptionRecordView,
  type SubscriptionView,
  subscriptionContractModel,
} from "./subscriptionContract.js";

const plan = {
  code: "standard",
  name: "スタンダード",
  description: "標準の契約",
  priceTaxIncludedYen: 11000,
  priceTaxExcludedYen: 10000,
  userLimit: 5,
  consultationLimitPerPeriod: 100,
  documentExtractionLimitPerPeriod: 20,
};

const record = (
  overrides: Partial<SubscriptionRecordView> = {},
): SubscriptionRecordView => ({
  tenantId: "tenant-a",
  planCode: "standard",
  status: "active",
  cancelAtPeriodEnd: false,
  currentPeriodStart: "2026-06-01T00:00:00.000Z",
  currentPeriodEnd: "2026-07-01T00:00:00.000Z",
  startedAt: "2026-06-01T00:00:00.000Z",
  endedAt: null,
  dataDeletedAt: null,
  ...overrides,
});

const viewOf = (
  subscription: SubscriptionRecordView | null,
  overrides: Partial<SubscriptionView> = {},
): SubscriptionView => ({
  subscription,
  plan: subscription === null ? null : plan,
  usage: {
    periodStart: "2026-06-01T00:00:00.000Z",
    consultationCount: 12,
    documentExtractionCount: 3,
  },
  accessMode: "full",
  dataDeletionDate: null,
  contactEmail: null,
  ...overrides,
});

describe("subscriptionContractModel", () => {
  it.each<{
    name: string;
    view: SubscriptionView;
    expected: Partial<ReturnType<typeof subscriptionContractModel>>;
  }>([
    {
      name: "an active contract shows the next payment and no cancellation",
      view: viewOf(record()),
      expected: {
        statusLabel: "利用中",
        nextPaymentOn: "2026年7月1日",
        cancellationLabel: null,
        notice: null,
        canCheckout: false,
        canOpenPortal: true,
      },
    },
    {
      name: "a cancelled contract shows the cancellation and no next payment",
      view: viewOf(record({ cancelAtPeriodEnd: true }), {
        dataDeletionDate: "2026-09-29T00:00:00.000Z",
      }),
      expected: {
        cancellationLabel: "期間の末で解約",
        nextPaymentOn: null,
        endOn: "2026年7月1日",
        dataDeletionOn: "2026年9月29日",
        notice: null,
      },
    },
    {
      name: "a pending payment asks for checkout and shows the payment notice",
      view: viewOf(
        record({
          status: "pendingPayment",
          startedAt: null,
          currentPeriodStart: null,
          currentPeriodEnd: null,
        }),
        {
          accessMode: "paymentRequired",
        },
      ),
      expected: {
        statusLabel: "支払い待ち",
        notice: "paymentRequired",
        canCheckout: true,
        canOpenPortal: false,
        nextPaymentOn: null,
      },
    },
    {
      name: "a failed payment shows the failure notice and offers the portal",
      view: viewOf(record({ status: "paymentFailed" }), {
        accessMode: "paymentRequired",
      }),
      expected: {
        statusLabel: "支払い失敗",
        notice: "paymentFailed",
        canCheckout: false,
        canOpenPortal: true,
        canOpenInvoice: true,
      },
    },
    {
      name: "an ended contract is export only and shows the end and deletion date",
      view: viewOf(
        record({
          status: "ended",
          endedAt: "2026-06-20T00:00:00.000Z",
          currentPeriodEnd: null,
        }),
        {
          accessMode: "exportOnly",
          dataDeletionDate: "2026-09-18T00:00:00.000Z",
        },
      ),
      expected: {
        statusLabel: "終了",
        endOn: "2026年6月20日",
        dataDeletionOn: "2026年9月18日",
        notice: "exportOnly",
        canCheckout: false,
        canOpenPortal: false,
      },
    },
    {
      name: "a deleted tenant shows the deleted notice",
      view: viewOf(
        record({
          status: "ended",
          endedAt: "2026-06-20T00:00:00.000Z",
          dataDeletedAt: "2026-09-18T00:00:00.000Z",
        }),
        {
          accessMode: "deleted",
        },
      ),
      expected: { notice: "deleted" },
    },
    {
      name: "a tenant without a subscription has no contract facts and no actions",
      view: viewOf(null),
      expected: {
        planName: null,
        statusLabel: null,
        canCheckout: false,
        canOpenPortal: false,
        notice: null,
      },
    },
  ])("$name", ({ view, expected }) => {
    expect(subscriptionContractModel(view)).toMatchObject(expected);
  });

  it("shows the usage against the plan limits", () => {
    const model = subscriptionContractModel(viewOf(record()));

    expect(model.usage).toEqual([
      { label: "AI への相談", used: 12, limit: 100 },
      { label: "資料の取り込み", used: 3, limit: 20 },
    ]);
  });

  it("shows the tax-included price of the plan", () => {
    expect(subscriptionContractModel(viewOf(record())).priceText).toBe(
      "11,000円（税込）/ 月",
    );
  });
});

describe("contractFactRows", () => {
  it.each<{
    name: string;
    view: SubscriptionView;
    labels: string[];
  }>([
    {
      name: "an active contract lists the start, end and next payment",
      view: viewOf(record()),
      labels: [
        "プラン",
        "料金",
        "状態",
        "開始日",
        "期間の終了日",
        "次回のお支払い日",
      ],
    },
    {
      name: "a failed payment keeps the start date that Stripe gave",
      view: viewOf(record({ status: "paymentFailed" })),
      labels: ["プラン", "料金", "状態", "開始日", "期間の終了日"],
    },
    {
      name: "a failed payment before any active period leaves out the start date",
      view: viewOf(record({ status: "paymentFailed", startedAt: null })),
      labels: ["プラン", "料金", "状態", "期間の終了日"],
    },
    {
      name: "a scheduled cancellation adds the cancellation row",
      view: viewOf(record({ cancelAtPeriodEnd: true })),
      labels: ["プラン", "料金", "状態", "解約", "開始日", "期間の終了日"],
    },
    {
      name: "a tenant without a subscription lists only the plan row",
      view: viewOf(null),
      labels: ["プラン"],
    },
  ])("$name", ({ view, labels }) => {
    const rows = contractFactRows(subscriptionContractModel(view));

    expect(rows.map((row) => row.label)).toEqual(labels);
  });

  it("gives every listed row a value and the plan row a placeholder without a plan", () => {
    const rows = contractFactRows(subscriptionContractModel(viewOf(null)));

    expect(rows).toEqual([{ label: "プラン", value: "まだ選んでいません" }]);
  });
});
