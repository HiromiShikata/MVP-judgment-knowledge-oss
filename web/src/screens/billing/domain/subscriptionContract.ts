export type SubscriptionStatus =
  "pendingPayment" | "active" | "paymentFailed" | "ended";

export type TenantAccessMode =
  "full" | "paymentRequired" | "exportOnly" | "deleted";

export type SubscriptionPlanView = {
  code: string;
  name: string;
  description: string;
  priceTaxIncludedYen: number;
  priceTaxExcludedYen: number;
  userLimit: number;
  consultationLimitPerPeriod: number;
  documentExtractionLimitPerPeriod: number;
};

export type SubscriptionRecordView = {
  tenantId: string;
  planCode: string | null;
  status: SubscriptionStatus;
  cancelAtPeriodEnd: boolean;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  startedAt: string | null;
  endedAt: string | null;
  dataDeletedAt: string | null;
};

export type SubscriptionUsageView = {
  periodStart: string;
  userCount: number;
  consultationCount: number;
  documentExtractionCount: number;
};

export type SubscriptionView = {
  subscription: SubscriptionRecordView | null;
  plan: SubscriptionPlanView | null;
  usage: SubscriptionUsageView;
  accessMode: TenantAccessMode;
  dataDeletionDate: string | null;
  contactEmail: string | null;
};

export type ContractNotice =
  "paymentRequired" | "paymentFailed" | "exportOnly" | "deleted" | null;

export type UsageRow = {
  label: string;
  used: number;
  limit: number | null;
};

export type UsageMeterItem = {
  label: string;
  used: number;
  limit: number;
  unit: string;
};

export type SubscriptionContractModel = {
  planName: string | null;
  priceText: string | null;
  statusLabel: string | null;
  cancellationLabel: string | null;
  startedOn: string | null;
  endOn: string | null;
  nextPaymentOn: string | null;
  dataDeletionOn: string | null;
  usage: UsageRow[];
  meter: UsageMeterItem[];
  notice: ContractNotice;
  canCheckout: boolean;
  canOpenPortal: boolean;
  canOpenInvoice: boolean;
  canChoosePlan: boolean;
  planCode: string | null;
};

const STATUS_LABELS: Record<SubscriptionStatus, string> = {
  pendingPayment: "支払い待ち",
  active: "利用中",
  paymentFailed: "支払い失敗",
  ended: "終了",
};

const dateFormatter = new Intl.DateTimeFormat("ja-JP", {
  year: "numeric",
  month: "long",
  day: "numeric",
  timeZone: "Asia/Tokyo",
});

const formatDate = (iso: string | null): string | null =>
  iso === null ? null : dateFormatter.format(new Date(iso));

const noticeFor = (view: SubscriptionView): ContractNotice => {
  if (view.accessMode === "full") return null;
  if (view.accessMode === "deleted") return "deleted";
  if (view.accessMode === "exportOnly") return "exportOnly";
  return view.subscription?.status === "paymentFailed"
    ? "paymentFailed"
    : "paymentRequired";
};

export const subscriptionContractModel = (
  view: SubscriptionView,
): SubscriptionContractModel => {
  const { subscription, plan } = view;
  const cancelScheduled =
    subscription !== null &&
    subscription.status === "active" &&
    subscription.cancelAtPeriodEnd;
  const nextPaymentOn =
    subscription !== null &&
    subscription.status === "active" &&
    !subscription.cancelAtPeriodEnd
      ? formatDate(subscription.currentPeriodEnd)
      : null;
  return {
    planName: plan?.name ?? null,
    priceText:
      plan === null
        ? null
        : `${plan.priceTaxIncludedYen.toLocaleString("ja-JP")}円（税込）/ 月`,
    statusLabel:
      subscription === null ? null : STATUS_LABELS[subscription.status],
    cancellationLabel: cancelScheduled ? "期間の末で解約" : null,
    startedOn: formatDate(subscription?.startedAt ?? null),
    endOn: formatDate(
      subscription?.endedAt ?? subscription?.currentPeriodEnd ?? null,
    ),
    nextPaymentOn,
    dataDeletionOn: formatDate(view.dataDeletionDate),
    usage: [
      {
        label: "AI への相談",
        used: view.usage.consultationCount,
        limit: plan?.consultationLimitPerPeriod ?? null,
      },
      {
        label: "資料の取り込み",
        used: view.usage.documentExtractionCount,
        limit: plan?.documentExtractionLimitPerPeriod ?? null,
      },
    ],
    notice: noticeFor(view),
    canCheckout:
      subscription !== null &&
      subscription.status === "pendingPayment" &&
      subscription.planCode !== null,
    canOpenInvoice: subscription?.status === "paymentFailed",
    canChoosePlan: subscription === null,
    canOpenPortal:
      subscription !== null &&
      (subscription.status === "active" ||
        subscription.status === "paymentFailed"),
    meter:
      plan === null
        ? []
        : [
            {
              label: "利用者数",
              used: view.usage.userCount,
              limit: plan.userLimit,
              unit: "人",
            },
            {
              label: "AI への相談",
              used: view.usage.consultationCount,
              limit: plan.consultationLimitPerPeriod,
              unit: "回",
            },
            {
              label: "資料の取り込み",
              used: view.usage.documentExtractionCount,
              limit: plan.documentExtractionLimitPerPeriod,
              unit: "回",
            },
          ],
    planCode: subscription?.planCode ?? null,
  };
};

export type ContractFactRow = { label: string; value: string };

export const contractFactRows = (
  model: SubscriptionContractModel,
): ContractFactRow[] =>
  [
    { label: "プラン", value: model.planName ?? "まだ選んでいません" },
    { label: "料金", value: model.priceText },
    { label: "状態", value: model.statusLabel },
    { label: "解約", value: model.cancellationLabel },
    { label: "開始日", value: model.startedOn },
    { label: "期間の終了日", value: model.endOn },
    { label: "次回のお支払い日", value: model.nextPaymentOn },
    { label: "データの削除予定日", value: model.dataDeletionOn },
  ].filter((row): row is ContractFactRow => row.value !== null);
