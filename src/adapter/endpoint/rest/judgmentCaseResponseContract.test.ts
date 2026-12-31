import { describe, expect, it } from "vitest";
import { call, createApiFixture, loginAs } from "./testSupport/apiFixture.js";

describe("judgment case decidedOn response contract", () => {
  it("includes decidedOn in list items and judgment case detail", async () => {
    const { app } = await createApiFixture();
    const cookie = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const listResponse = await call(app, cookie, "GET", "/api/judgment-cases");
    const list = await listResponse.json();
    expect(list.items[0]).toHaveProperty("decidedOn");
    expect(list.items[0].decidedOn).toMatch(/^(\d{4}-\d{2}-\d{2})?$/);

    const detailResponse = await call(
      app,
      cookie,
      "GET",
      `/api/judgment-cases/${list.items[0].id}`,
    );
    const detail = await detailResponse.json();
    expect(detail).toHaveProperty("decidedOn");
    expect(detail.decidedOn).toMatch(/^(\d{4}-\d{2}-\d{2})?$/);
  });
});
