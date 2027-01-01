import { ForbiddenError } from "../../entity/DomainError.js";
import { tenantAccessMode } from "../../subscription/tenantAccessMode.js";
import type { AppDependencies } from "../adapter-interface/ports.js";
import { type AuthenticatedUser, requirePermission } from "../sessionAuth.js";

const isOwner = async (
  dependencies: AppDependencies,
  auth: AuthenticatedUser,
  tenantId: string,
): Promise<boolean> => {
  const roles = await dependencies.roleRepository.listRoles(tenantId);
  return roles.some(
    (role) => role.kind === "owner" && auth.user.roleIds.includes(role.id),
  );
};

export const requireTenantExportAccess = async (
  dependencies: AppDependencies,
  auth: AuthenticatedUser,
  tenantId: string,
): Promise<void> => {
  requirePermission(auth, "exportTenantData");
  const subscription =
    await dependencies.tenantSubscriptionRepository.findTenantSubscription(
      tenantId,
    );
  const mode = tenantAccessMode(subscription, dependencies.clock.now());
  if (mode === "full") return;
  if (mode === "exportOnly" && (await isOwner(dependencies, auth, tenantId)))
    return;
  throw new ForbiddenError();
};
