import { describe, expect, it } from "vitest";
import {
  canSeeSidebarLink,
  type SidebarAccess,
  visibleSidebarGroups,
} from "./sidebarLinks";

const member: SidebarAccess = {
  isSuperAdmin: false,
  permissions: ["consult"],
};
const owner: SidebarAccess = {
  isSuperAdmin: false,
  permissions: ["consult", "manageSubscription", "manageUsers"],
};
const superAdmin: SidebarAccess = { isSuperAdmin: true, permissions: [] };

const linkPaths = (
  paidSaasEnabled: boolean,
  access: SidebarAccess | null,
): string[] =>
  visibleSidebarGroups(paidSaasEnabled, access).flatMap((group) =>
    group.links.map(([path]) => path),
  );

describe("canSeeSidebarLink", () => {
  it.each([
    { path: "/", access: null, expected: true },
    { path: "/account-security", access: null, expected: false },
    { path: "/account-security", access: member, expected: true },
    { path: "/account-security", access: superAdmin, expected: true },
    { path: "/consultations", access: null, expected: false },
    { path: "/consultations", access: member, expected: true },
    { path: "/users", access: member, expected: false },
    { path: "/users", access: owner, expected: true },
    { path: "/tenants", access: owner, expected: false },
    { path: "/tenants", access: superAdmin, expected: true },
    { path: "/unknown-path", access: superAdmin, expected: true },
    { path: "/unknown-path", access: owner, expected: false },
  ])("$path for $access is $expected", ({ path, access, expected }) => {
    expect(canSeeSidebarLink(path, access)).toBe(expected);
  });
});

describe("visibleSidebarGroups", () => {
  it("shows the account security entry to every signed-in user with paid mode off", () => {
    expect(linkPaths(false, member)).toContain("/account-security");
    expect(linkPaths(false, owner)).toContain("/account-security");
  });

  it("hides every signed-in link from a signed-out visitor except the dashboard", () => {
    expect(linkPaths(true, null)).toEqual(["/"]);
    expect(linkPaths(false, null)).toEqual(["/"]);
  });

  it("shows the paid group only when paid mode is on", () => {
    expect(linkPaths(false, owner)).not.toContain("/subscription");
    expect(linkPaths(true, owner)).toContain("/subscription");
  });

  it("drops a group that has no visible link", () => {
    const titles = visibleSidebarGroups(false, member).map(
      (group) => group.title,
    );
    expect(titles).not.toContain("運営");
    expect(titles).not.toContain("管理");
    expect(titles).toContain("アカウント");
  });
});
