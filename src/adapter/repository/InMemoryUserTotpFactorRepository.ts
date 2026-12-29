import type { UserTotpFactor } from "../../domain/entity/UserTotpFactor.js";
import type { UserTotpFactorRepository } from "../../domain/usecase/adapter-interface/repository/UserTotpFactorRepository.js";

export class InMemoryUserTotpFactorRepository
  implements UserTotpFactorRepository
{
  private readonly factors = new Map<string, UserTotpFactor>();

  async findUserTotpFactor(userId: string) {
    return this.factors.get(userId) ?? null;
  }

  async saveUserTotpFactor(factor: UserTotpFactor) {
    this.factors.set(factor.userId, factor);
  }

  async deleteUserTotpFactor(userId: string) {
    this.factors.delete(userId);
  }

  async acceptTotpTimeStep(userId: string, timeStep: number) {
    const factor = this.factors.get(userId);
    if (!factor) return false;
    if (factor.lastUsedTimeStep !== null && factor.lastUsedTimeStep >= timeStep)
      return false;
    factor.lastUsedTimeStep = timeStep;
    return true;
  }

  async consumeRecoveryCodeHash(userId: string, codeHash: string) {
    const factor = this.factors.get(userId);
    if (!factor?.recoveryCodeHashes.includes(codeHash)) return false;
    factor.recoveryCodeHashes = factor.recoveryCodeHashes.filter(
      (hash) => hash !== codeHash,
    );
    return true;
  }
}
