import { describe, expect, it } from "vitest";
import type { PermissionCode } from "../entity/Permission.js";
import type { AppDependencies } from "./adapter-interface/ports.js";
import { authenticate, hashSessionToken } from "./sessionAuth.js";

const SESSION_TOKEN = "session-token";

const ownerRole = {
  id: "role-owner",
  name: "Owner",
  kind: "owner",
  tenantId: "tenant-1",
  permissions: [
    "viewJudgmentCases",
    "manageSubscription",
    "viewAuditLog",
    "exportTenantData",
  ] as PermissionCode[],
};

const dependenciesWithFlag = async (
  enabled: boolean,
): Promise<AppDependencies> => {
  const tokenHash = await hashSessionToken(SESSION_TOKEN);
  return {
    paidSaas: { enabled },
    sessionRepository: {
      findSessionByTokenHash: async (hash: string) =>
        hash === tokenHash
          ? {
              tokenHash,
              userId: "user-1",
              tenantId: "tenant-1",
              expiresAt: "2999-01-01T00:00:00Z",
            }
          : null,
    },
    userRepository: {
      findUserById: async () => ({
        id: "user-1",
        tenantId: "tenant-1",
        roleIds: ["role-owner"],
      }),
    },
    roleRepository: { listRoles: async () => [ownerRole] },
  } as unknown as AppDependencies;
};

describe("authenticate", () => {
  it.each([
    {
      enabled: false,
      expected: ["viewJudgmentCases"],
    },
    {
      enabled: true,
      expected: [
        "viewJudgmentCases",
        "manageSubscription",
        "viewAuditLog",
        "exportTenantData",
      ],
    },
  ])(
    "grants only the permissions the paid flag allows when PAID_SAAS_ENABLED is $enabled",
    async ({ enabled, expected }) => {
      const auth = await authenticate(
        await dependenciesWithFlag(enabled),
        SESSION_TOKEN,
      );
      expect(auth.permissions).toEqual(expected);
    },
  );
});
