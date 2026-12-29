export type TenantDataExport = Record<string, unknown[]>;

export interface TenantDataPort {
  exportAll(tenantId: string): Promise<TenantDataExport>;
  deleteAll(tenantId: string): Promise<void>;
}
