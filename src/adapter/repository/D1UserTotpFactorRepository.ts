import type { UserTotpFactor } from "../../domain/entity/UserTotpFactor.js";
import type { UserTotpFactorRepository } from "../../domain/usecase/adapter-interface/repository/UserTotpFactorRepository.js";
import type { D1DatabaseLike } from "./D1JudgmentCaseRepository.js";

const parseHashes = (value: unknown): string[] => {
  if (typeof value !== "string") return [];
  const parsed: unknown = JSON.parse(value);
  return Array.isArray(parsed)
    ? parsed.filter((item): item is string => typeof item === "string")
    : [];
};

export class D1UserTotpFactorRepository implements UserTotpFactorRepository {
  constructor(private readonly database: D1DatabaseLike) {}

  async findUserTotpFactor(userId: string): Promise<UserTotpFactor | null> {
    const row = await this.database
      .prepare(
        "SELECT user_id,encrypted_secret,confirmed_at,last_used_time_step,failed_attempt_count,locked_until,recovery_code_hashes FROM user_totp_factor WHERE user_id=?",
      )
      .bind(userId)
      .first();
    return row === null
      ? null
      : {
          userId: String(row.user_id),
          encryptedSecret: String(row.encrypted_secret),
          confirmedAt:
            row.confirmed_at === null
              ? null
              : new Date(String(row.confirmed_at)),
          lastUsedTimeStep:
            row.last_used_time_step === null
              ? null
              : Number(row.last_used_time_step),
          failedAttemptCount: Number(row.failed_attempt_count),
          lockedUntil:
            row.locked_until === null
              ? null
              : new Date(String(row.locked_until)),
          recoveryCodeHashes: parseHashes(row.recovery_code_hashes),
        };
  }

  async saveUserTotpFactor(factor: UserTotpFactor) {
    await this.database
      .prepare(
        "INSERT OR REPLACE INTO user_totp_factor (user_id,encrypted_secret,confirmed_at,last_used_time_step,failed_attempt_count,locked_until,recovery_code_hashes) VALUES (?,?,?,?,?,?,?)",
      )
      .bind(
        factor.userId,
        factor.encryptedSecret,
        factor.confirmedAt?.toISOString() ?? null,
        factor.lastUsedTimeStep,
        factor.failedAttemptCount,
        factor.lockedUntil?.toISOString() ?? null,
        JSON.stringify(factor.recoveryCodeHashes),
      )
      .run();
  }

  async deleteUserTotpFactor(userId: string) {
    await this.database
      .prepare("DELETE FROM user_totp_factor WHERE user_id=?")
      .bind(userId)
      .run();
  }

  async acceptTotpTimeStep(userId: string, timeStep: number) {
    const row = await this.database
      .prepare(
        "UPDATE user_totp_factor SET last_used_time_step=? WHERE user_id=? AND (last_used_time_step IS NULL OR last_used_time_step<?) RETURNING user_id",
      )
      .bind(timeStep, userId, timeStep)
      .first();
    return row !== null;
  }

  async consumeRecoveryCodeHash(userId: string, codeHash: string) {
    const current = await this.database
      .prepare(
        "SELECT recovery_code_hashes FROM user_totp_factor WHERE user_id=?",
      )
      .bind(userId)
      .first();
    if (current === null) return false;
    const hashes = parseHashes(current.recovery_code_hashes);
    if (!hashes.includes(codeHash)) return false;
    const remaining = hashes.filter((hash) => hash !== codeHash);
    const row = await this.database
      .prepare(
        "UPDATE user_totp_factor SET recovery_code_hashes=? WHERE user_id=? AND recovery_code_hashes=? RETURNING user_id",
      )
      .bind(JSON.stringify(remaining), userId, current.recovery_code_hashes)
      .first();
    return row !== null;
  }
}
