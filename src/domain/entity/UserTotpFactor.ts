export type UserTotpFactor = {
  userId: string;
  encryptedSecret: string;
  confirmedAt: Date | null;
  lastUsedTimeStep: number | null;
  failedAttemptCount: number;
  lockedUntil: Date | null;
  recoveryCodeHashes: string[];
};
