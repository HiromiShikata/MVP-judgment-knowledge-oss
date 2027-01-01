import { createHmac, randomBytes, randomUUID } from "node:crypto";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { pathToFileURL } from "node:url";

type StubCustomer = { id: string; email: string; name: string };
type StubSubscription = {
  id: string;
  customer: string;
  status: "active" | "past_due" | "canceled";
  cancelAtPeriodEnd: boolean;
  currentPeriodStart: number;
  currentPeriodEnd: number;
};
type StubCheckoutSession = {
  id: string;
  customer: string;
  successUrl: string;
  cancelUrl: string;
  stripePriceId: string | null;
  status: "open" | "complete" | "expired";
  subscriptionId: string | null;
};
type StubPortalSession = { id: string; customer: string; returnUrl: string };
type StubInvoice = {
  id: string;
  customer: string;
  subscriptionId: string;
  status: "open" | "paid";
};

export type StubStripeOptions = {
  port: number;
  host: string;
  webhookSecret: string;
  appWebhookUrl: string;
  stubBaseUrl: string;
  periodDays: number;
};

const PERIOD_SECONDS = (days: number): number => days * 24 * 60 * 60;

const randomId = (prefix: string): string =>
  `${prefix}_${randomBytes(12).toString("hex")}`;

const readBody = (request: IncomingMessage): Promise<string> =>
  new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });

const sendJson = (
  response: ServerResponse,
  status: number,
  body: unknown,
): void => {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
};

const sendHtml = (response: ServerResponse, html: string): void => {
  response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  response.end(html);
};

const redirect = (response: ServerResponse, location: string): void => {
  response.writeHead(303, { location });
  response.end();
};

const signPayload = (secret: string, payload: string): string => {
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHmac("sha256", secret)
    .update(`${timestamp}.${payload}`)
    .digest("hex");
  return `t=${timestamp},v1=${signature}`;
};

export const startStubStripeServer = (
  options: StubStripeOptions,
): Promise<ReturnType<typeof createServer>> => {
  const customers = new Map<string, StubCustomer>();
  const subscriptions = new Map<string, StubSubscription>();
  const checkoutSessions = new Map<string, StubCheckoutSession>();
  const portalSessions = new Map<string, StubPortalSession>();
  const invoices = new Map<string, StubInvoice>();

  const invoiceJson = (invoice: StubInvoice) => ({
    id: invoice.id,
    object: "invoice",
    customer: invoice.customer,
    status: invoice.status,
    hosted_invoice_url: `${options.stubBaseUrl}/stub/invoice/${invoice.id}`,
    parent: {
      subscription_details: { subscription: invoice.subscriptionId },
    },
  });

  const checkoutSessionJson = (session: StubCheckoutSession) => ({
    id: session.id,
    object: "checkout.session",
    url: `${options.stubBaseUrl}/stub/checkout/${session.id}`,
    customer: session.customer,
    mode: "subscription",
    status: session.status,
    metadata: { stripePriceId: session.stripePriceId ?? "" },
  });

  const subscriptionJson = (subscription: StubSubscription) => ({
    id: subscription.id,
    object: "subscription",
    customer: subscription.customer,
    status: subscription.status,
    cancel_at_period_end: subscription.cancelAtPeriodEnd,
    items: {
      object: "list",
      data: [
        {
          current_period_start: subscription.currentPeriodStart,
          current_period_end: subscription.currentPeriodEnd,
        },
      ],
    },
  });

  const deliverWebhook = async (
    type: string,
    object: Record<string, unknown>,
  ): Promise<number> => {
    const payload = JSON.stringify({
      id: randomUUID().replaceAll("-", ""),
      object: "event",
      type,
      data: { object },
    });
    const response = await fetch(options.appWebhookUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "stripe-signature": signPayload(options.webhookSecret, payload),
      },
      body: payload,
    });
    console.log(`stub stripe webhook ${type} -> ${response.status}`);
    return response.status;
  };

  const activateSubscription = (
    customerId: string,
    status: StubSubscription["status"],
  ): StubSubscription => {
    const now = Math.floor(Date.now() / 1000);
    const existing = [...subscriptions.values()].find(
      (subscription) => subscription.customer === customerId,
    );
    const subscription: StubSubscription = {
      id: existing?.id ?? randomId("sub"),
      customer: customerId,
      status,
      cancelAtPeriodEnd: false,
      currentPeriodStart: now,
      currentPeriodEnd: now + PERIOD_SECONDS(options.periodDays),
    };
    subscriptions.set(subscription.id, subscription);
    return subscription;
  };

  const handleApi = async (
    method: string,
    path: string,
    body: URLSearchParams,
    response: ServerResponse,
  ): Promise<void> => {
    if (method === "POST" && path === "/v1/customers") {
      const customer: StubCustomer = {
        id: randomId("cus"),
        email: body.get("email") ?? "",
        name: body.get("name") ?? "",
      };
      customers.set(customer.id, customer);
      sendJson(response, 200, { id: customer.id, object: "customer" });
      return;
    }
    if (method === "POST" && path === "/v1/checkout/sessions") {
      const customerId = body.get("customer") ?? "";
      if (!customers.has(customerId)) {
        sendJson(response, 400, { error: { message: "no such customer" } });
        return;
      }
      const session: StubCheckoutSession = {
        id: randomId("cs"),
        customer: customerId,
        successUrl: body.get("success_url") ?? "",
        cancelUrl: body.get("cancel_url") ?? "",
        stripePriceId: body.get("line_items[0][price]"),
        status: "open",
        subscriptionId: null,
      };
      checkoutSessions.set(session.id, session);
      sendJson(response, 200, checkoutSessionJson(session));
      return;
    }
    if (method === "POST" && path === "/v1/billing_portal/sessions") {
      const customerId = body.get("customer") ?? "";
      if (!customers.has(customerId)) {
        sendJson(response, 400, { error: { message: "no such customer" } });
        return;
      }
      const session: StubPortalSession = {
        id: randomId("bps"),
        customer: customerId,
        returnUrl: body.get("return_url") ?? "",
      };
      portalSessions.set(session.id, session);
      sendJson(response, 200, {
        id: session.id,
        object: "billing_portal.session",
        url: `${options.stubBaseUrl}/stub/portal/${session.id}`,
      });
      return;
    }
    if (method === "GET" && path === "/v1/subscriptions") {
      const customerId = body.get("customer") ?? "";
      const data = [...subscriptions.values()]
        .filter((subscription) => subscription.customer === customerId)
        .map(subscriptionJson);
      sendJson(response, 200, { object: "list", data });
      return;
    }
    if (method === "GET" && path === "/v1/checkout/sessions") {
      const customerId = body.get("customer") ?? "";
      const status = body.get("status");
      const data = [...checkoutSessions.values()]
        .filter(
          (session) =>
            session.customer === customerId &&
            (status === null || session.status === status),
        )
        .map(checkoutSessionJson);
      sendJson(response, 200, { object: "list", data });
      return;
    }
    if (method === "GET" && path === "/v1/invoices") {
      const customerId = body.get("customer") ?? "";
      const status = body.get("status");
      const data = [...invoices.values()]
        .filter(
          (invoice) =>
            invoice.customer === customerId &&
            (status === null || invoice.status === status),
        )
        .map(invoiceJson);
      sendJson(response, 200, { object: "list", data });
      return;
    }
    const checkoutExpireMatch =
      /^\/v1\/checkout\/sessions\/([^/]+)\/expire$/.exec(path);
    if (method === "POST" && checkoutExpireMatch !== null) {
      const session = checkoutSessions.get(checkoutExpireMatch[1] ?? "");
      if (session === undefined) {
        sendJson(response, 404, { error: { message: "no such session" } });
        return;
      }
      session.status = "expired";
      sendJson(response, 200, checkoutSessionJson(session));
      return;
    }
    const subscriptionMatch = /^\/v1\/subscriptions\/([^/]+)$/.exec(path);
    if (method === "GET" && subscriptionMatch !== null) {
      const subscription = subscriptions.get(subscriptionMatch[1] ?? "");
      if (subscription === undefined) {
        sendJson(response, 404, { error: { message: "no such subscription" } });
        return;
      }
      sendJson(response, 200, subscriptionJson(subscription));
      return;
    }
    sendJson(response, 404, {
      error: { message: `unknown ${method} ${path}` },
    });
  };

  const handleStub = async (
    method: string,
    path: string,
    response: ServerResponse,
  ): Promise<void> => {
    const checkoutMatch = /^\/stub\/checkout\/([^/]+)$/.exec(path);
    if (method === "GET" && checkoutMatch !== null) {
      const session = checkoutSessions.get(checkoutMatch[1] ?? "");
      if (session === undefined) {
        sendJson(response, 404, { error: "unknown checkout session" });
        return;
      }
      sendHtml(
        response,
        `<!doctype html><html lang="ja"><body><h1>Stripe テスト決済（スタブ）</h1>
<form method="post" action="/stub/checkout/${session.id}/pay"><button id="stub-pay" type="submit">テストカードで支払う</button></form>
<form method="post" action="/stub/checkout/${session.id}/decline"><button id="stub-decline" type="submit">カード拒否で支払う</button></form>
<form method="post" action="/stub/checkout/${session.id}/cancel"><button id="stub-cancel" type="submit">キャンセル</button></form>
</body></html>`,
      );
      return;
    }
    const checkoutActionMatch =
      /^\/stub\/checkout\/([^/]+)\/(pay|decline|cancel)$/.exec(path);
    if (method === "POST" && checkoutActionMatch !== null) {
      const session = checkoutSessions.get(checkoutActionMatch[1] ?? "");
      const action = checkoutActionMatch[2];
      if (session === undefined) {
        sendJson(response, 404, { error: "unknown checkout session" });
        return;
      }
      if (action === "cancel") {
        redirect(response, session.cancelUrl);
        return;
      }
      if (action === "pay") {
        const subscription = activateSubscription(session.customer, "active");
        session.subscriptionId = subscription.id;
        session.status = "complete";
        await deliverWebhook("checkout.session.completed", {
          id: session.id,
          object: "checkout.session",
          mode: "subscription",
          customer: session.customer,
          subscription: subscription.id,
        });
        redirect(response, session.successUrl);
        return;
      }
      const subscription = activateSubscription(session.customer, "past_due");
      session.subscriptionId = subscription.id;
      session.status = "complete";
      const invoice: StubInvoice = {
        id: randomId("in"),
        customer: session.customer,
        subscriptionId: subscription.id,
        status: "open",
      };
      invoices.set(invoice.id, invoice);
      await deliverWebhook("invoice.payment_failed", invoiceJson(invoice));
      redirect(response, session.cancelUrl);
      return;
    }
    const portalMatch = /^\/stub\/portal\/([^/]+)$/.exec(path);
    if (method === "GET" && portalMatch !== null) {
      const session = portalSessions.get(portalMatch[1] ?? "");
      if (session === undefined) {
        sendJson(response, 404, { error: "unknown portal session" });
        return;
      }
      sendHtml(
        response,
        `<!doctype html><html lang="ja"><body><h1>Stripe カスタマーポータル（スタブ）</h1>
<form method="post" action="/stub/portal/${session.id}/cancel"><button id="stub-portal-cancel" type="submit">サブスクリプションを解約する</button></form>
<form method="post" action="/stub/portal/${session.id}/card"><button id="stub-portal-card" type="submit">支払いカードを変更する</button></form>
<a id="stub-portal-return" href="${session.returnUrl}">戻る</a>
</body></html>`,
      );
      return;
    }
    const portalCancelMatch = /^\/stub\/portal\/([^/]+)\/cancel$/.exec(path);
    if (method === "POST" && portalCancelMatch !== null) {
      const session = portalSessions.get(portalCancelMatch[1] ?? "");
      if (session === undefined) {
        sendJson(response, 404, { error: "unknown portal session" });
        return;
      }
      const subscription = [...subscriptions.values()].find(
        (candidate) => candidate.customer === session.customer,
      );
      if (subscription === undefined) {
        sendJson(response, 404, { error: "no subscription" });
        return;
      }
      subscription.cancelAtPeriodEnd = true;
      await deliverWebhook("customer.subscription.updated", {
        ...subscriptionJson(subscription),
      });
      redirect(response, session.returnUrl);
      return;
    }
    const invoicePageMatch = /^\/stub\/invoice\/([^/]+)$/.exec(path);
    if (method === "GET" && invoicePageMatch !== null) {
      const invoice = invoices.get(invoicePageMatch[1] ?? "");
      if (invoice === undefined) {
        sendJson(response, 404, { error: "unknown invoice" });
        return;
      }
      sendHtml(
        response,
        `<!doctype html><html lang="ja"><body><h1>Stripe 請求書（スタブ）</h1>
<form method="post" action="/stub/invoice/${invoice.id}/pay"><button id="stub-invoice-pay" type="submit">未払いの請求書を支払う</button></form>
</body></html>`,
      );
      return;
    }
    const invoicePayMatch = /^\/stub\/invoice\/([^/]+)\/pay$/.exec(path);
    if (method === "POST" && invoicePayMatch !== null) {
      const invoice = invoices.get(invoicePayMatch[1] ?? "");
      if (invoice === undefined) {
        sendJson(response, 404, { error: "unknown invoice" });
        return;
      }
      if (invoice.status === "paid") {
        sendHtml(
          response,
          '<!doctype html><html lang="ja"><body>支払い済み</body></html>',
        );
        return;
      }
      const subscription = subscriptions.get(invoice.subscriptionId);
      if (subscription === undefined) {
        sendJson(response, 404, { error: "no subscription" });
        return;
      }
      invoice.status = "paid";
      const renewed = activateSubscription(invoice.customer, "active");
      await deliverWebhook("invoice.paid", invoiceJson(invoice));
      await deliverWebhook("customer.subscription.updated", {
        ...subscriptionJson(renewed),
      });
      sendHtml(
        response,
        '<!doctype html><html lang="ja"><body>支払いが完了しました</body></html>',
      );
      return;
    }
    const portalCardMatch = /^\/stub\/portal\/([^/]+)\/card$/.exec(path);
    if (method === "POST" && portalCardMatch !== null) {
      const session = portalSessions.get(portalCardMatch[1] ?? "");
      if (session === undefined) {
        sendJson(response, 404, { error: "unknown portal session" });
        return;
      }
      redirect(response, session.returnUrl);
      return;
    }
    sendJson(response, 404, { error: "unknown stub page" });
  };

  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://stub.local");
    const method = request.method ?? "GET";
    readBody(request)
      .then((raw) => {
        if (url.pathname.startsWith("/stub/")) {
          return handleStub(method, url.pathname, response);
        }
        return handleApi(
          method,
          url.pathname,
          method === "GET" ? url.searchParams : new URLSearchParams(raw),
          response,
        );
      })
      .catch((error: unknown) => {
        console.error("stub stripe failure", error);
        sendJson(response, 500, { error: { message: "stub failure" } });
      });
  });
  return new Promise((resolve) => {
    server.listen(options.port, options.host, () => resolve(server));
  });
};

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET ?? "";
  if (webhookSecret === "")
    throw new Error("STRIPE_WEBHOOK_SECRET is required");
  const port = Number(process.env.STRIPE_STUB_PORT ?? "8026");
  const stubBaseUrl = `http://127.0.0.1:${port}`;
  await startStubStripeServer({
    port,
    host: "127.0.0.1",
    webhookSecret,
    appWebhookUrl:
      process.env.STRIPE_STUB_APP_WEBHOOK_URL ??
      "http://127.0.0.1:8799/api/stripe/webhook",
    stubBaseUrl,
    periodDays: 30,
  });
  console.log(`stub Stripe listening on ${stubBaseUrl}`);
}
