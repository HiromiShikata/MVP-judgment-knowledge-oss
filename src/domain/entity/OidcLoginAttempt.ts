export type OidcLoginAttempt = {
  stateHash: string;
  tenantId: string;
  nonce: string;
  codeVerifier: string;
  expiresAt: Date;
};
