import type { Role } from "../../domain/entity/Role.js";
import type { RoleRepository } from "../../domain/usecase/adapter-interface/repository/RoleRepository.js";

export class InMemoryRoleRepository implements RoleRepository {
  private readonly roles: Role[];
  private readonly assignedRoleIds: Set<string>;

  constructor(roles: Role[] = [], assignedRoleIds: readonly string[] = []) {
    this.roles = roles;
    this.assignedRoleIds = new Set(assignedRoleIds);
  }

  async findRoleById(
    tenantId: string | null,
    id: string,
  ): Promise<Role | null> {
    return (
      this.roles.find((role) => role.id === id && role.tenantId === tenantId) ??
      null
    );
  }

  async listRoles(tenantId: string | null): Promise<Role[]> {
    return this.roles.filter((role) => role.tenantId === tenantId);
  }

  async saveRole(role: Role): Promise<void> {
    if (this.roles.some((item) => item.id === role.id))
      throw new Error("Role already exists");
    this.roles.push(role);
  }

  async updateRole(role: Role): Promise<void> {
    const index = this.roles.findIndex((item) => item.id === role.id);
    if (index < 0) throw new Error("Role not found");
    this.roles[index] = role;
  }

  async deleteRole(tenantId: string, id: string): Promise<void> {
    const index = this.roles.findIndex(
      (role) => role.id === id && role.tenantId === tenantId,
    );
    if (index >= 0) this.roles.splice(index, 1);
  }

  async isRoleAssigned(roleId: string): Promise<boolean> {
    return this.assignedRoleIds.has(roleId);
  }
}
