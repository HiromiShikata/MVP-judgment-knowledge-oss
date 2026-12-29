import type { TenantOidcConnection } from "../../../entity/TenantOidcConnection.js";

export interface TenantOidcConnectionRepository {
  findTenantOidcConnection(
    tenantId: string,
  ): Promise<TenantOidcConnection | null>;
  saveTenantOidcConnection(connection: TenantOidcConnection): Promise<void>;
  deleteTenantOidcConnection(tenantId: string): Promise<void>;
}
