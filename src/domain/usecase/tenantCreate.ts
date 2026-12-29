import type { AppDependencies } from "./adapter-interface/ports.js";
import { ownerPermissions } from "./permissionList.js";
import { authenticate, requirePermission } from "./sessionAuth.js";
export const tenantCreate = async (
  dependencies: AppDependencies,
  token: string,
  input: {
    name: string;
    ownerEmail: string;
    ownerName: string;
    ownerPassword?: string;
  },
) => {
  const auth = await authenticate(dependencies, token);
  requirePermission(auth, "manageTenants");
  const id = `tenant-${crypto.randomUUID()}`;
  await dependencies.tenantRepository.saveTenant({
    id,
    name: input.name,
    loginMethods: input.ownerPassword ? ["google", "password"] : ["google"],
    allowedEmailDomain: null,
    totpRequired: false,
  });
  const role = {
    id: `role-owner-${id}`,
    name: "Owner",
    kind: "owner" as const,
    permissions: ownerPermissions(),
    tenantId: id,
  };
  await dependencies.roleRepository.saveRole(role);
  await dependencies.userRepository.saveUser({
    id: `user-${crypto.randomUUID()}`,
    email: input.ownerEmail,
    name: input.ownerName,
    passwordHash: input.ownerPassword
      ? await dependencies.passwordHasher.hash(input.ownerPassword)
      : "",
    status: "invited",
    tenantId: id,
    roleIds: [role.id],
    organizationIds: [],
    viewableOrganizationIds: [],
  });
  return { id, name: input.name };
};
