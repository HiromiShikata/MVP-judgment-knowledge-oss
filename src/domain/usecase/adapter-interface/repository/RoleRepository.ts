import type { Role } from "../../../entity/Role.js";

export interface RoleRepository {
  findRoleById(tenantId: string | null, id: string): Promise<Role | null>;
  listRoles(tenantId: string | null): Promise<Role[]>;
  saveRole(role: Role): Promise<void>;
  updateRole(role: Role): Promise<void>;
  deleteRole(tenantId: string, id: string): Promise<void>;
  isRoleAssigned(roleId: string): Promise<boolean>;
}
