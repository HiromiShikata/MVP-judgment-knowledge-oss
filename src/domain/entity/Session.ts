export type Session = {
  tokenHash: string;
  userId: string;
  tenantId: string | null;
  expiresAt: string;
};
