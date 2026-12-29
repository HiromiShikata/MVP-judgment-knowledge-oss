import { describe, expect, it } from "vitest";
import { paidRouteDecision } from "./paidRouteGate";

describe("paidRouteDecision", () => {
  it("waits until the paid SaaS setting is loaded", () => {
    expect(paidRouteDecision(null)).toBe("wait");
  });

  it("opens paid routes when paid SaaS is enabled", () => {
    expect(paidRouteDecision(true)).toBe("open");
  });

  it("redirects to login when paid SaaS is disabled", () => {
    expect(paidRouteDecision(false)).toBe("login");
  });
});
