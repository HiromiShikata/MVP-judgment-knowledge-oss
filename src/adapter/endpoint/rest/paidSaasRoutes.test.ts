import { describe, expect, it } from "vitest";
import { createInMemoryDependencies } from "../../repository/createInMemoryDependencies.js";
import { createApp } from "./createApp.js";

const disabled = () =>
  createApp(
    createInMemoryDependencies({
      paidSaas: {
        enabled: false,
        plans: [],
        appBaseUrl: "",
        errorNotificationTo: null,
        productName: "判断ナレッジ",
        tenantDataDeletionEnabled: false,
        legalVersions: {
          termsOfService: "",
          privacyPolicy: "",
          commercialTransactions: "",
        },
      },
    }),
  );

describe("paid SaaS routes with the flag OFF", () => {
  it.each<{ name: string; method: string; path: string }>([
    { name: "public plans", method: "GET", path: "/api/public/plans" },
    {
      name: "public legal document",
      method: "GET",
      path: "/api/public/legal/termsOfService",
    },
    {
      name: "signup request",
      method: "POST",
      path: "/api/public/signup-requests",
    },
    { name: "signup", method: "POST", path: "/api/public/signups" },
    { name: "subscription", method: "GET", path: "/api/subscription" },
    {
      name: "checkout session",
      method: "POST",
      path: "/api/subscription/checkout-sessions",
    },
    { name: "stripe webhook", method: "POST", path: "/api/stripe/webhook" },
    { name: "tenant export", method: "GET", path: "/api/tenant-export" },
    {
      name: "password reset request",
      method: "POST",
      path: "/api/public/password-reset-requests",
    },
    { name: "totp enrollment", method: "POST", path: "/api/me/totp" },
    {
      name: "tenant oidc connection",
      method: "GET",
      path: "/api/tenant-oidc-connection",
    },
    { name: "oidc start", method: "GET", path: "/api/auth/oidc/start" },
    { name: "audit log", method: "GET", path: "/api/audit-log" },
  ])("answers 404 for $name", async ({ method, path }) => {
    const response = await disabled().request(path, { method });
    expect(response.status).toBe(404);
  });
});
