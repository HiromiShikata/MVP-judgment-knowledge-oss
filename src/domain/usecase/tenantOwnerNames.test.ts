import { describe, expect, it } from "vitest";
import { createInMemoryDependencies } from "../../adapter/repository/createInMemoryDependencies.js";
import { ForbiddenError } from "../entity/DomainError.js";
import type { Role } from "../entity/Role.js";
import type { User } from "../entity/User.js";
import { hashSessionToken } from "./sessionAuth.js";
import { tenantOwnerNames } from "./tenantOwnerNames.js";

const token = "session-token";
const roles: Role[] = [
  {
    id: "manager",
    name: "Manager",
    kind: "custom",
    permissions: ["manageUsers"],
    tenantId: "tenant-a",
  },
  {
    id: "owner",
    name: "Owner",
    kind: "owner",
    permissions: [],
    tenantId: "tenant-a",
  },
  {
    id: "member",
    name: "Member",
    kind: "custom",
    permissions: [],
    tenantId: "tenant-a",
  },
  {
    id: "other-owner",
    name: "Owner",
    kind: "owner",
    permissions: [],
    tenantId: "tenant-b",
  },
];

const user = (id: string, tenantId: string, roleIds: string[]): User => ({
  id,
  email: `${id}@example.test`,
  name: `Name ${id}`,
  passwordHash: "hash",
  status: "active",
  tenantId,
  roleIds,
  organizationIds: [],
  viewableOrganizationIds: [],
});

const setup = async (users: User[], sessionUserId: string) => {
  const dependencies = createInMemoryDependencies({ users, roles });
  await dependencies.sessionRepository.saveSession({
    tokenHash: await hashSessionToken(token),
    userId: sessionUserId,
    tenantId: "tenant-a",
    expiresAt: "9999-12-31T23:59:59.000Z",
  });
  return dependencies;
};

describe("tenantOwnerNames", () => {
  it("returns only the session tenant owner beyond the first 200 users", async () => {
    const users = [
      user("manager-user", "tenant-a", ["manager"]),
      ...Array.from({ length: 199 }, (_, index) =>
        user(`member-${index}`, "tenant-a", ["member"]),
      ),
      user("owner-user", "tenant-a", ["owner"]),
      user("other-user", "tenant-b", ["other-owner"]),
    ];
    const dependencies = await setup(users, "manager-user");
    expect(await tenantOwnerNames(dependencies, token)).toEqual({
      items: ["Name owner-user"],
    });
  });

  it("excludes users without an owner role", async () => {
    const dependencies = await setup(
      [
        user("manager-user", "tenant-a", ["manager"]),
        user("member-user", "tenant-a", ["member"]),
        user("owner-user", "tenant-a", ["owner", "member"]),
      ],
      "manager-user",
    );
    expect(await tenantOwnerNames(dependencies, token)).toEqual({
      items: ["Name owner-user"],
    });
  });

  it("rejects a session without manageUsers", async () => {
    const dependencies = await setup(
      [user("member-user", "tenant-a", ["member"])],
      "member-user",
    );
    await expect(tenantOwnerNames(dependencies, token)).rejects.toThrow(
      ForbiddenError,
    );
  });
});
