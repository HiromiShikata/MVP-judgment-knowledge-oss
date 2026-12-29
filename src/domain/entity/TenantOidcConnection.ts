export type TenantOidcConnection = {
  tenantId: string;
  issuer: string;
  clientId: string;
  encryptedClientSecret: string;
  enabled: boolean;
};
