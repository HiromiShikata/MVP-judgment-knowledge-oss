import { describe, expect, it } from "vitest";
import { loginPathFor, safeNextPath } from "../../shared/loginPath";
import {
  canReadJudgmentCriteria,
  hasPermission,
  ownTenantName,
  protectedPageState,
  requiredPermissionForPath,
  sessionGateState,
} from "./accessGate";

describe("access gate", () => {
  it("accepts only safe next paths", () => {
    const cases = [
      ["", "/"],
      ["?next=%2F%2Fevil.test", "/"],
      ["?next=https%3A%2F%2Fevil.test", "/"],
      ["?next=%2F%5Cevil.test", "/"],
      ["?next=%2Fconsultations%2Fnew%3Fx%3D1", "/consultations/new?x=1"],
      ["?next=%2F", "/"],
    ];
    for (const [input, expected] of cases)
      expect(safeNextPath(input)).toBe(expected);
  });
  it("preserves the requested path and search in the login URL", () => {
    const cases = [
      ["/consultations", "", "/login?next=%2Fconsultations"],
      [
        "/consultations/new",
        "?x=1",
        "/login?next=%2Fconsultations%2Fnew%3Fx%3D1",
      ],
    ];
    for (const [path, search, expected] of cases)
      expect(loginPathFor(path, search)).toBe(expected);
  });
  it("maps protected screens to permissions", () => {
    const cases: [string, string | null][] = [
      ["/users", "manageUsers"],
      ["/roles", "manageUsers"],
      ["/roles/123", "manageUsers"],
      ["/organizations", "manageOrganizations"],
      ["/settings", "manageTenantSettings"],
      ["/tenants", "manageTenants"],
      ["/documents", "registerDocuments"],
      ["/consultations", null],
      ["/consultations/new", null],
      ["/judgment-cases", null],
      ["/", null],
    ];
    for (const [path, expected] of cases)
      expect(requiredPermissionForPath(path)).toBe(expected);
  });
  it("allows explicit permission or tenant management", () => {
    const cases: [string[], string, boolean][] = [
      [["manageUsers"], "manageUsers", true],
      [["manageTenants"], "manageUsers", true],
      [["consult"], "manageUsers", false],
      [[], "manageTenants", false],
    ];
    for (const [permissions, required, expected] of cases)
      expect(hasPermission(permissions, required)).toBe(expected);
  });
});

it("distinguishes session loading failures from waiting and ready states", () => {
  expect(sessionGateState(false, false)).toBe("waiting");
  expect(sessionGateState(false, true)).toBe("error");
  expect(sessionGateState(true, false)).toBe("ready");
});

describe("judgment criteria access", () => {
  it("allows tenant management permission to read criteria", () => {
    expect(canReadJudgmentCriteria(["manageTenants"])).toBe(true);
  });

  it("allows explicit criteria permission to read criteria", () => {
    expect(canReadJudgmentCriteria(["viewJudgmentCriteria"])).toBe(true);
  });

  it("denies criteria access without permission", () => {
    expect(canReadJudgmentCriteria([])).toBe(false);
  });
});

describe("own tenant name", () => {
  it("returns the session tenant name rather than another tenant name", () => {
    expect(
      ownTenantName({
        tenant: { id: "tenant-1", name: "Current tenant" },
        tenants: [{ id: "tenant-2", name: "Other tenant" }],
      }),
    ).toBe("Current tenant");
  });

  it("returns undefined when the session has no tenant", () => {
    expect(ownTenantName({ tenant: null, tenants: [] })).toBeUndefined();
  });
});

describe("protected page state", () => {
  it("stays loading while the session is undefined or null and pending", () => {
    expect(protectedPageState(undefined, true, null, "manageUsers")).toBe(
      "loading",
    );
    expect(protectedPageState(null, true, null, "manageUsers")).toBe("loading");
  });

  it("redirects after an unauthorized session response", () => {
    expect(protectedPageState(null, false, 401, "manageUsers")).toBe(
      "redirect",
    );
  });

  it("denies a session without the required permission", () => {
    expect(
      protectedPageState({ permissions: [] }, false, null, "manageUsers"),
    ).toBe("denied");
  });

  it("is ready when the session has the required permission", () => {
    expect(
      protectedPageState(
        { permissions: ["manageUsers"] },
        false,
        null,
        "manageUsers",
      ),
    ).toBe("ready");
  });

  it("is ready for a session on a page without a required permission", () => {
    expect(protectedPageState({ permissions: [] }, false, null, null)).toBe(
      "ready",
    );
  });
});
