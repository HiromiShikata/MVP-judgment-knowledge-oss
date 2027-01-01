import type { Meta, StoryObj } from "@storybook/react";
import {
  type SubscriptionView,
  subscriptionContractModel,
} from "../../domain/subscriptionContract";
import { SubscriptionContractPanel } from "./SubscriptionContractPanel";

const standardPlan = {
  code: "standard",
  name: "スタンダード",
  description: "標準の契約",
  priceTaxIncludedYen: 11000,
  priceTaxExcludedYen: 10000,
  userLimit: 5,
  consultationLimitPerPeriod: 100,
  documentExtractionLimitPerPeriod: 20,
};

const usage = {
  periodStart: "2026-06-01T00:00:00.000Z",
  userCount: 3,
  consultationCount: 12,
  documentExtractionCount: 3,
};

const activeRecord = {
  tenantId: "tenant-a",
  planCode: "standard",
  status: "active" as const,
  cancelAtPeriodEnd: false,
  currentPeriodStart: "2026-06-01T00:00:00.000Z",
  currentPeriodEnd: "2026-07-01T00:00:00.000Z",
  startedAt: "2026-06-01T00:00:00.000Z",
  endedAt: null,
  dataDeletedAt: null,
};

const viewOf = (
  subscription: SubscriptionView["subscription"],
  overrides: Partial<SubscriptionView> = {},
): SubscriptionView => ({
  subscription,
  plan: subscription === null ? null : standardPlan,
  usage,
  accessMode: "full",
  dataDeletionDate: null,
  contactEmail: null,
  ...overrides,
});

const meta = {
  title: "Billing/SubscriptionContractPanel",
  component: SubscriptionContractPanel,
  args: {
    contactEmail: "support@example.test",
    busy: false,
    actionError: null,
    onCheckout: () => undefined,
    onOpenPortal: () => undefined,
    onOpenInvoice: () => undefined,
  },
} satisfies Meta<typeof SubscriptionContractPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

const withView = (view: SubscriptionView): Story => ({
  args: { model: subscriptionContractModel(view) },
});

export const Active: Story = withView(viewOf(activeRecord));

export const CancellationScheduled: Story = withView(
  viewOf(
    { ...activeRecord, cancelAtPeriodEnd: true },
    {
      dataDeletionDate: "2026-09-29T00:00:00.000Z",
    },
  ),
);

export const PendingPayment: Story = withView(
  viewOf(
    {
      ...activeRecord,
      status: "pendingPayment",
      startedAt: null,
      currentPeriodStart: null,
      currentPeriodEnd: null,
    },
    {
      accessMode: "paymentRequired",
      usage: { ...usage, consultationCount: 0, documentExtractionCount: 0 },
    },
  ),
);

export const PendingWithoutPlan: Story = withView(
  viewOf(
    {
      ...activeRecord,
      planCode: null,
      status: "pendingPayment",
      startedAt: null,
      currentPeriodStart: null,
      currentPeriodEnd: null,
    },
    {
      accessMode: "paymentRequired",
      plan: null,
      usage: {
        ...usage,
        userCount: 0,
        consultationCount: 0,
        documentExtractionCount: 0,
      },
    },
  ),
);

export const PaymentFailed: Story = withView(
  viewOf(
    { ...activeRecord, status: "paymentFailed" },
    { accessMode: "paymentRequired" },
  ),
);

export const Ended: Story = withView(
  viewOf(
    {
      ...activeRecord,
      status: "ended",
      currentPeriodEnd: null,
      endedAt: "2026-06-20T00:00:00.000Z",
    },
    {
      accessMode: "exportOnly",
      dataDeletionDate: "2026-09-18T00:00:00.000Z",
    },
  ),
);

export const DataDeleted: Story = withView(
  viewOf(
    {
      ...activeRecord,
      status: "ended",
      currentPeriodEnd: null,
      endedAt: "2026-06-20T00:00:00.000Z",
      dataDeletedAt: "2026-09-18T00:00:00.000Z",
    },
    {
      accessMode: "deleted",
      dataDeletionDate: "2026-09-18T00:00:00.000Z",
    },
  ),
);

export const NoSubscription: Story = withView(viewOf(null));

export const ActionFailed: Story = {
  args: {
    ...withView(viewOf(activeRecord)).args,
    actionError: "操作に失敗しました。もう一度お試しください。",
  },
};

export const ActionInProgress: Story = {
  args: {
    ...withView(viewOf(activeRecord)).args,
    busy: true,
  },
};
