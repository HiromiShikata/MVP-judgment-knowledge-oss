import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  type SubscriptionView,
  subscriptionContractModel,
} from "../../domain/subscriptionContract";
import { SubscriptionContractPanel } from "./SubscriptionContractPanel";

const activeView: SubscriptionView = {
  subscription: {
    tenantId: "tenant-a",
    planCode: "standard",
    status: "active",
    cancelAtPeriodEnd: false,
    currentPeriodStart: "2026-06-01T00:00:00.000Z",
    currentPeriodEnd: "2026-07-01T00:00:00.000Z",
    startedAt: "2026-06-01T00:00:00.000Z",
    endedAt: null,
    dataDeletedAt: null,
  },
  plan: {
    code: "standard",
    name: "スタンダード",
    description: "標準の契約",
    priceTaxIncludedYen: 11000,
    priceTaxExcludedYen: 10000,
    userLimit: 5,
    consultationLimitPerPeriod: 100,
    documentExtractionLimitPerPeriod: 20,
  },
  usage: {
    periodStart: "2026-06-01T00:00:00.000Z",
    userCount: 3,
    consultationCount: 12,
    documentExtractionCount: 3,
  },
  accessMode: "full",
  dataDeletionDate: null,
  contactEmail: null,
};

const render = (contactEmail: string | null) =>
  renderToStaticMarkup(
    <SubscriptionContractPanel
      model={subscriptionContractModel(activeView)}
      contactEmail={contactEmail}
      busy={false}
      actionError={null}
      onCheckout={() => undefined}
      onOpenPortal={() => undefined}
      onOpenInvoice={() => undefined}
    />,
  );

describe("SubscriptionContractPanel", () => {
  it("names the portal button with 解約 and states the method and the end of the paid period next to it", () => {
    const markup = render(null);

    expect(markup).toContain(">支払いと契約を管理・解約<");
    expect(markup).toContain(
      "解約は「支払いと契約を管理・解約」から、決済サービスの画面で行えます。",
    );
    expect(markup).toContain("解約しても、支払い済みの期間の末まで使えます。");
  });

  it("shows the contact address on the contract screen", () => {
    expect(render("support@example.test")).toContain(
      'href="mailto:support@example.test"',
    );
  });
});
