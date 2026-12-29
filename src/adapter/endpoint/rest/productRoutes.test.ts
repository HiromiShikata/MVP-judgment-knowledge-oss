import { describe, expect, it } from "vitest";
import { createInMemoryDependencies } from "../../repository/createInMemoryDependencies.js";
import { InMemoryClock } from "../../repository/InMemoryClock.js";
import { InMemoryMailSender } from "../../repository/InMemoryMailSender.js";
import { createApp } from "./createApp.js";
import { call } from "./testSupport/apiFixture.js";

const START = new Date("2026-06-01T00:00:00.000Z");

const createSetup = (productName: string | undefined) => {
  const mail = new InMemoryMailSender();
  const deps = createInMemoryDependencies({
    clock: new InMemoryClock(START),
    mail,
    ...(productName === undefined
      ? {}
      : {
          paidSaas: {
            enabled: true,
            productName,
            plans: [],
            appBaseUrl: "https://app.example",
            errorNotificationTo: null,
            tenantDataDeletionEnabled: false,
            legalVersions: {
              termsOfService: "tos",
              privacyPolicy: "privacy",
              commercialTransactions: "commercial",
            },
          },
        }),
  });
  return { app: createApp(deps), mail };
};

describe("productRoutes", () => {
  it.each<{
    name: string;
    productName: string | undefined;
    expected: string;
  }>([
    {
      name: "serves the default product name",
      productName: undefined,
      expected: "判断ナレッジ",
    },
    {
      name: "serves the configured product name",
      productName: "テスト製品",
      expected: "テスト製品",
    },
  ])("$name", async ({ productName, expected }) => {
    const { app } = createSetup(productName);

    const response = await call(app, "", "GET", "/api/public/product");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ productName: expected });
  });

  it.each<{ name: string; productName: string; subjectPrefix: string }>([
    {
      name: "uses the configured name in the sign-up mail subject",
      productName: "テスト製品",
      subjectPrefix: "テスト製品への新規登録",
    },
    {
      name: "uses the default name in the sign-up mail subject",
      productName: "判断ナレッジ",
      subjectPrefix: "判断ナレッジへの新規登録",
    },
  ])("$name", async ({ productName, subjectPrefix }) => {
    const { app, mail } = createSetup(productName);

    const response = await call(
      app,
      "",
      "POST",
      "/api/public/signup-requests",
      {
        email: "new-tenant@example.test",
      },
    );

    expect(response.status).toBe(202);
    expect(mail.sent.map((message) => message.subject)).toEqual([
      subjectPrefix,
    ]);
  });
});
