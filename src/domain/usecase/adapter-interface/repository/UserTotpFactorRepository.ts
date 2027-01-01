import type { UserTotpFactor } from "../../../entity/UserTotpFactor.js";

export interface UserTotpFactorRepository {
  findUserTotpFactor(userId: string): Promise<UserTotpFactor | null>;
  saveUserTotpFactor(factor: UserTotpFactor): Promise<void>;
  deleteUserTotpFactor(userId: string): Promise<void>;
  acceptTotpTimeStep(userId: string, timeStep: number): Promise<boolean>;
  consumeRecoveryCodeHash(userId: string, codeHash: string): Promise<boolean>;
}
