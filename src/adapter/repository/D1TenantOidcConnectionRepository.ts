import type { TenantOidcConnection } from "../../domain/entity/TenantOidcConnection.js";
import type { TenantOidcConnectionRepository } from "../../domain/usecase/adapter-interface/repository/TenantOidcConnectionRepository.js";
import type { D1DatabaseLike } from "./D1JudgmentCaseRepository.js";

export class D1TenantOidcConnectionRepository
  implements TenantOidcConnectionRepository
{
  constructor(private readonly database: D1DatabaseLike) {}

  async findTenantOidcConnection(
    tenantId: string,
  ): Promise<TenantOidcConnection | null> {
    const row = await this.database
      .prepare(
        "SELECT tenant_id,issuer,client_id,encrypted_client_secret,enabled FROM tenant_oidc_connection WHERE tenant_id=?",
      )
      .bind(tenantId)
      .first();
    return row
      ? {
          tenantId: String(row.tenant_id),
          issuer: String(row.issuer),
          clientId: String(row.client_id),
          encryptedClientSecret: String(row.encrypted_client_secret),
          enabled: Number(row.enabled) === 1,
        }
      : null;
  }

  async saveTenantOidcConnection(
    connection: TenantOidcConnection,
  ): Promise<void> {
    await this.database
      .prepare(
        "INSERT INTO tenant_oidc_connection (tenant_id,issuer,client_id,encrypted_client_secret,enabled) VALUES (?,?,?,?,?) ON CONFLICT(tenant_id) DO UPDATE SET issuer=excluded.issuer, client_id=excluded.client_id, encrypted_client_secret=excluded.encrypted_client_secret, enabled=excluded.enabled",
      )
      .bind(
        connection.tenantId,
        connection.issuer,
        connection.clientId,
        connection.encryptedClientSecret,
        connection.enabled ? 1 : 0,
      )
      .run();
  }

  async deleteTenantOidcConnection(tenantId: string): Promise<void> {
    await this.database
      .prepare("DELETE FROM tenant_oidc_connection WHERE tenant_id=?")
      .bind(tenantId)
      .run();
  }
}
