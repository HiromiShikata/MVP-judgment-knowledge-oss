import type { TenantOidcConnection } from "../../domain/entity/TenantOidcConnection.js";
import type { TenantOidcConnectionRepository } from "../../domain/usecase/adapter-interface/repository/TenantOidcConnectionRepository.js";

export class InMemoryTenantOidcConnectionRepository
  implements TenantOidcConnectionRepository
{
  private readonly connections = new Map<string, TenantOidcConnection>();

  async findTenantOidcConnection(tenantId: string) {
    return this.connections.get(tenantId) ?? null;
  }

  async saveTenantOidcConnection(connection: TenantOidcConnection) {
    this.connections.set(connection.tenantId, connection);
  }

  async deleteTenantOidcConnection(tenantId: string) {
    this.connections.delete(tenantId);
  }
}
