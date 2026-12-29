export type TotpEnrollment = { secret: string; otpauthUrl: string };

export type SecondFactorMode = "totp" | "recoveryCode";
