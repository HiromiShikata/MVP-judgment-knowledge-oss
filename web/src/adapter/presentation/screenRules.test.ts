import { describe, expect, it } from "vitest";
import {
  ownerTenantNameForRow,
  ownTenantName,
  protectedPageState,
  shouldLoadTenants,
} from "./accessGate";

describe("protected session page state", () => {
  it("shows the error state when session loading fails", () => {
    expect(protectedPageState(null, false, null, null, true)).toBe("error");
  });
});

describe("users page tenant rules", () => {
  it.each([
    [["manageUsers"], false],
    [["viewJudgmentCriteria"], false],
    [["manageTenants"], true],
  ])("decides whether to load tenants for %j", (permissions, expected) => {
    expect(shouldLoadTenants(permissions)).toBe(expected);
  });

  it("uses the session tenant name for the owner row", () => {
    const session = {
      tenant: { id: "tenant-1", name: "Current tenant" },
      tenants: [{ id: "tenant-2", name: "Other tenant" }],
      permissions: ["manageUsers"],
    };
    expect(ownerTenantNameForRow(session)).toBe(ownTenantName(session));
    expect(ownerTenantNameForRow(session)).toBe("Current tenant");
  });
});
