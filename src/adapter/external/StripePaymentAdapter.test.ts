import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { BadRequestError } from "../../domain/entity/DomainError.js";
import type { StripeSubscriptionStatus } from "../../domain/usecase/adapter-interface/paidSaasPorts.js";
import {
  parseStripeSubscriptionStatus,
  StripePaymentAdapter,
} from "./StripePaymentAdapter.js";

const API_BASE_URL = "http://stripe-mock.test:12111";
const SECRET_KEY = "sk_test_unit_only";
const WEBHOOK_SECRET = "whsec_unit_only";
const TAX_RATE_ID = "txr_unit_standard";

type CapturedRequest = {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string;
};

const stubFetch = (responses: unknown[]) => {
  const requests: CapturedRequest[] = [];
  const fetchFunction = (async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ) => {
    requests.push({
      url: String(input),
      method: init?.method ?? "GET",
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
      body: String(init?.body ?? ""),
    });
    const body = responses.shift();
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  return { fetchFunction, requests };
};

const adapterWith = (responses: unknown[] = []) => {
  const stub = stubFetch(responses);
  const adapter = new StripePaymentAdapter({
    secretKey: SECRET_KEY,
    webhookSecret: WEBHOOK_SECRET,
    taxRateId: TAX_RATE_ID,
    apiBaseUrl: API_BASE_URL,
    fetchFunction: stub.fetchFunction,
  });
  return { adapter, requests: stub.requests };
};

const signedHeader = (rawBody: string, timestampSeconds: number) => {
  const v1 = createHmac("sha256", WEBHOOK_SECRET)
    .update(`${timestampSeconds}.${rawBody}`)
    .digest("hex");
  return `t=${timestampSeconds},v1=${v1}`;
};

const eventBody = (type: string, object: Record<string, unknown>) =>
  JSON.stringify({
    id: "evt_unit_1",
    object: "event",
    type,
    data: { object },
  });

const nowSeconds = () => Math.floor(Date.now() / 1000);

const stripeSubscription = (
  overrides: Record<string, unknown> = {},
): Record<string, unknown> => ({
  id: "sub_unit_1",
  object: "subscription",
  customer: "cus_unit_1",
  status: "active",
  cancel_at_period_end: false,
  items: {
    object: "list",
    data: [
      {
        id: "si_unit_1",
        current_period_start: 1780272000,
        current_period_end: 1782864000,
      },
    ],
  },
  ...overrides,
});

describe("StripePaymentAdapter construction", () => {
  it.each([
    {
      name: "an empty secret key",
      secretKey: "",
      webhookSecret: WEBHOOK_SECRET,
    },
    {
      name: "an empty webhook secret",
      secretKey: SECRET_KEY,
      webhookSecret: " ",
      taxRateId: TAX_RATE_ID,
    },
    {
      name: "an empty tax rate id",
      secretKey: SECRET_KEY,
      webhookSecret: WEBHOOK_SECRET,
      taxRateId: "",
    },
  ])("refuses $name", ({ secretKey, webhookSecret, taxRateId }) => {
    expect(
      () =>
        new StripePaymentAdapter({
          secretKey,
          webhookSecret,
          taxRateId,
          apiBaseUrl: API_BASE_URL,
        }),
    ).toThrow();
  });

  it("refuses an API base URL that is not http or https", () => {
    expect(
      () =>
        new StripePaymentAdapter({
          secretKey: SECRET_KEY,
          webhookSecret: WEBHOOK_SECRET,
          taxRateId: TAX_RATE_ID,
          apiBaseUrl: "ftp://stripe-mock.test",
        }),
    ).toThrow();
  });
});

describe("request building", () => {
  it("creates a customer against the configured base URL with an idempotency key", async () => {
    const { adapter, requests } = adapterWith([
      { id: "cus_unit_1", object: "customer" },
    ]);

    const id = await adapter.createCustomer({
      tenantId: "tenant-a",
      email: "owner@example.test",
      name: "テナント A",
      idempotencyKey: "customer-tenant-a",
    });

    expect(id).toBe("cus_unit_1");
    expect(requests).toHaveLength(1);
    expect(requests[0]?.url).toBe(`${API_BASE_URL}/v1/customers`);
    expect(requests[0]?.method).toBe("POST");
    expect(requests[0]?.headers["idempotency-key"]).toBe("customer-tenant-a");
    expect(requests[0]?.headers.authorization).toBe(`Bearer ${SECRET_KEY}`);
    const form = new URLSearchParams(requests[0]?.body);
    expect(form.get("email")).toBe("owner@example.test");
    expect(form.get("name")).toBe("テナント A");
    expect(form.get("metadata[tenantId]")).toBe("tenant-a");
  });

  it("creates a card-only monthly checkout session with the tenant in metadata", async () => {
    const { adapter, requests } = adapterWith([
      {
        id: "cs_unit_1",
        object: "checkout.session",
        url: "https://checkout.example.test/cs_unit_1",
      },
    ]);

    const url = await adapter.createCheckoutSession({
      tenantId: "tenant-a",
      stripeCustomerId: "cus_unit_1",
      stripePriceId: "price_standard_monthly",
      successUrl: "https://app.example/subscription?checkout=success",
      cancelUrl: "https://app.example/subscription?checkout=cancel",
      idempotencyKey: "checkout-tenant-a-standard",
    });

    expect(url).toBe("https://checkout.example.test/cs_unit_1");
    expect(requests[0]?.url).toBe(`${API_BASE_URL}/v1/checkout/sessions`);
    expect(requests[0]?.headers["idempotency-key"]).toBe(
      "checkout-tenant-a-standard",
    );
    const form = new URLSearchParams(requests[0]?.body);
    expect(form.get("mode")).toBe("subscription");
    expect(form.get("customer")).toBe("cus_unit_1");
    expect(form.get("client_reference_id")).toBe("tenant-a");
    expect(form.get("allowed_payment_method_types[0]")).toBe("card");
    expect(form.get("line_items[0][price]")).toBe("price_standard_monthly");
    expect(form.get("line_items[0][quantity]")).toBe("1");
    expect(form.get("line_items[0][tax_rates][0]")).toBe(TAX_RATE_ID);
    expect(form.get("subscription_data[metadata][tenantId]")).toBe("tenant-a");
    expect(form.get("success_url")).toBe(
      "https://app.example/subscription?checkout=success",
    );
    expect(form.get("cancel_url")).toBe(
      "https://app.example/subscription?checkout=cancel",
    );
  });

  it("fails when Stripe answers a checkout session without a URL", async () => {
    const { adapter } = adapterWith([
      { id: "cs_unit_2", object: "checkout.session", url: null },
    ]);

    await expect(
      adapter.createCheckoutSession({
        tenantId: "tenant-a",
        stripeCustomerId: "cus_unit_1",
        stripePriceId: "price_standard_monthly",
        successUrl: "https://app.example/subscription",
        cancelUrl: "https://app.example/subscription",
        idempotencyKey: "checkout-tenant-a-standard",
      }),
    ).rejects.toThrow();
  });

  it("creates a customer portal session for the customer", async () => {
    const { adapter, requests } = adapterWith([
      {
        id: "bps_unit_1",
        object: "billing_portal.session",
        url: "https://portal.example.test/bps_unit_1",
      },
    ]);

    const url = await adapter.createPortalSession({
      stripeCustomerId: "cus_unit_1",
      returnUrl: "https://app.example/subscription",
    });

    expect(url).toBe("https://portal.example.test/bps_unit_1");
    expect(requests[0]?.url).toBe(`${API_BASE_URL}/v1/billing_portal/sessions`);
    const form = new URLSearchParams(requests[0]?.body);
    expect(form.get("customer")).toBe("cus_unit_1");
    expect(form.get("return_url")).toBe("https://app.example/subscription");
  });
});

describe("subscription snapshot", () => {
  it("reads the billing period from the subscription items and the customer id", async () => {
    const { adapter, requests } = adapterWith([
      stripeSubscription({ status: "active", cancel_at_period_end: true }),
    ]);

    const snapshot = await adapter.getSubscription("sub_unit_1");

    expect(requests[0]?.url).toBe(
      `${API_BASE_URL}/v1/subscriptions/sub_unit_1`,
    );
    expect(requests[0]?.method).toBe("GET");
    expect(snapshot).toEqual({
      stripeCustomerId: "cus_unit_1",
      stripeSubscriptionId: "sub_unit_1",
      status: "active",
      currentPeriodStart: new Date(1780272000 * 1000),
      currentPeriodEnd: new Date(1782864000 * 1000),
      cancelAtPeriodEnd: true,
    });
  });

  it("accepts an expanded customer object", async () => {
    const { adapter } = adapterWith([
      stripeSubscription({
        customer: { id: "cus_expanded", object: "customer" },
      }),
    ]);

    const snapshot = await adapter.getSubscription("sub_unit_1");

    expect(snapshot.stripeCustomerId).toBe("cus_expanded");
  });

  it.each<{ stripeStatus: string; expected: StripeSubscriptionStatus }>([
    { stripeStatus: "active", expected: "active" },
    { stripeStatus: "canceled", expected: "canceled" },
    { stripeStatus: "incomplete", expected: "incomplete" },
    { stripeStatus: "incomplete_expired", expected: "incomplete_expired" },
    { stripeStatus: "past_due", expected: "past_due" },
    { stripeStatus: "paused", expected: "paused" },
    { stripeStatus: "trialing", expected: "trialing" },
    { stripeStatus: "unpaid", expected: "unpaid" },
  ])(
    "passes Stripe status $stripeStatus through as $expected",
    async ({ stripeStatus, expected }) => {
      const { adapter } = adapterWith([
        stripeSubscription({ status: stripeStatus }),
      ]);

      const snapshot = await adapter.getSubscription("sub_unit_1");

      expect(snapshot.status).toBe(expected);
    },
  );

  it("rejects a status this adapter does not know", () => {
    expect(() => parseStripeSubscriptionStatus("archived")).toThrow();
  });
});

describe("webhook signature", () => {
  it.each<{
    type: string;
    object: Record<string, unknown>;
    expected: string | null;
  }>([
    {
      type: "customer.subscription.updated",
      object: { id: "sub_a", customer: "cus_a" },
      expected: "sub_a",
    },
    {
      type: "checkout.session.completed",
      object: { id: "cs_a", customer: "cus_a", subscription: "sub_b" },
      expected: "sub_b",
    },
    {
      type: "invoice.paid",
      object: {
        id: "in_a",
        customer: "cus_a",
        parent: {
          type: "subscription_details",
          subscription_details: { subscription: "sub_c" },
        },
      },
      expected: "sub_c",
    },
    {
      type: "invoice.payment_failed",
      object: {
        id: "in_b",
        customer: "cus_a",
        parent: {
          type: "subscription_details",
          subscription_details: { subscription: { id: "sub_d" } },
        },
      },
      expected: "sub_d",
    },
    {
      type: "charge.succeeded",
      object: { id: "ch_a", customer: "cus_a" },
      expected: null,
    },
  ])(
    "reads the subscription id of $type",
    async ({ type, object, expected }) => {
      const { adapter, requests } = adapterWith();
      const rawBody = eventBody(type, object);

      const envelope = await adapter.verifyWebhook(
        rawBody,
        signedHeader(rawBody, nowSeconds()),
      );

      expect(envelope).toEqual({
        eventId: "evt_unit_1",
        type,
        stripeSubscriptionId: expected,
      });
      expect(requests).toHaveLength(0);
    },
  );

  it("refuses a signature made with another secret", async () => {
    const { adapter } = adapterWith();
    const rawBody = eventBody("invoice.paid", { id: "in_a" });
    const forged = `t=${nowSeconds()},v1=${"0".repeat(64)}`;

    await expect(adapter.verifyWebhook(rawBody, forged)).rejects.toBeInstanceOf(
      BadRequestError,
    );
  });

  it("refuses a body that was changed after signing", async () => {
    const { adapter } = adapterWith();
    const signed = eventBody("invoice.paid", { id: "in_a" });
    const header = signedHeader(signed, nowSeconds());

    await expect(
      adapter.verifyWebhook(
        eventBody("invoice.paid", { id: "in_changed" }),
        header,
      ),
    ).rejects.toBeInstanceOf(BadRequestError);
  });

  it.each([
    { name: "a timestamp 301 seconds old", offset: -301, accepted: false },
    { name: "a timestamp 299 seconds old", offset: -299, accepted: true },
  ])(
    "uses a 300 second tolerance and refuses $name when $accepted is false",
    async ({ offset, accepted }) => {
      const { adapter } = adapterWith();
      const rawBody = eventBody("invoice.paid", { id: "in_a" });
      const header = signedHeader(rawBody, nowSeconds() + offset);

      const result = adapter.verifyWebhook(rawBody, header);

      if (accepted) {
        await expect(result).resolves.toMatchObject({ eventId: "evt_unit_1" });
      } else {
        await expect(result).rejects.toBeInstanceOf(BadRequestError);
      }
    },
  );
});
