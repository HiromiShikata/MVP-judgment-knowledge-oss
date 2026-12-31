import type { Tenant } from "../../../entity/Tenant.js";

export interface TenantRepository {
  findTenantById(id: string): Promise<Tenant | null>;
  listTenants(): Promise<Tenant[]>;
  saveTenant(tenant: Tenant): Promise<void>;
  updateTenant(tenant: Tenant): Promise<void>;
}
