import type { Tenant } from "../../domain/entity/Tenant.js";
import type { TenantRepository } from "../../domain/usecase/adapter-interface/repository/TenantRepository.js";

export class InMemoryTenantRepository implements TenantRepository {
  private readonly tenants: Tenant[];

  constructor(tenants: Tenant[] = []) {
    this.tenants = tenants;
  }

  async findTenantById(id: string): Promise<Tenant | null> {
    return this.tenants.find((tenant) => tenant.id === id) ?? null;
  }

  async listTenants(): Promise<Tenant[]> {
    return [...this.tenants];
  }

  async saveTenant(tenant: Tenant): Promise<void> {
    if (this.tenants.some((item) => item.id === tenant.id))
      throw new Error("Tenant already exists");
    this.tenants.push(tenant);
  }

  async updateTenant(tenant: Tenant): Promise<void> {
    const index = this.tenants.findIndex((item) => item.id === tenant.id);
    if (index < 0) throw new Error("Tenant not found");
    this.tenants[index] = tenant;
  }
}
