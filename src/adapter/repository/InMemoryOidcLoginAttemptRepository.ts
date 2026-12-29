import type { OidcLoginAttempt } from "../../domain/entity/OidcLoginAttempt.js";
import type { OidcLoginAttemptRepository } from "../../domain/usecase/adapter-interface/repository/OidcLoginAttemptRepository.js";

export class InMemoryOidcLoginAttemptRepository
  implements OidcLoginAttemptRepository
{
  private readonly attempts = new Map<string, OidcLoginAttempt>();

  async findOidcLoginAttemptByStateHash(stateHash: string) {
    return this.attempts.get(stateHash) ?? null;
  }

  async saveOidcLoginAttempt(attempt: OidcLoginAttempt) {
    this.attempts.set(attempt.stateHash, attempt);
  }

  async deleteOidcLoginAttempt(stateHash: string) {
    this.attempts.delete(stateHash);
  }

  async consumeOidcLoginAttempt(stateHash: string, now: Date) {
    const attempt = this.attempts.get(stateHash);
    if (attempt === undefined || attempt.expiresAt.getTime() <= now.getTime())
      return null;
    this.attempts.delete(stateHash);
    return attempt;
  }
}
