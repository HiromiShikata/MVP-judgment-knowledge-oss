export type LoginChallenge = {
  id: string;
  userId: string;
  tenantId: string | null;
  tokenHash: string;
  expiresAt: Date;
  purpose: "totp" | "totpEnrollment";
};
