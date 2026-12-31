import { describe, expect, it } from "vitest";
import { call, createApiFixture, loginAs } from "./testSupport/apiFixture.js";

const longQuery = "判断の根拠となる長い検索語で一覧の絞り込みを行う";

describe("list search with a query longer than the D1 LIKE pattern limit", () => {
  it("the query is longer than 50 bytes", () => {
    expect(Buffer.byteLength(longQuery, "utf8")).toBeGreaterThan(50);
  });

  it.each([
    "/api/judgment-cases",
    "/api/organizations",
    "/api/documents",
    "/api/judgment-criteria",
    "/api/users",
    "/api/consultations",
  ])("%s returns 200 for a long query", async (path) => {
    const { app } = await createApiFixture();
    const cookie = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const response = await call(
      app,
      cookie,
      "GET",
      `${path}?q=${encodeURIComponent(longQuery)}`,
    );
    expect(response.status).toBe(200);
    expect(Array.isArray((await response.json()).items)).toBe(true);
  });
});
