import type { LoginChallenge } from "../../domain/entity/LoginChallenge.js";
import type { LoginChallengeRepository } from "../../domain/usecase/adapter-interface/repository/LoginChallengeRepository.js";
import type { D1DatabaseLike } from "./D1JudgmentCaseRepository.js";

export class D1LoginChallengeRepository implements LoginChallengeRepository {
  constructor(private readonly database: D1DatabaseLike) {}

  async findLoginChallengeByTokenHash(
    tokenHash: string,
  ): Promise<LoginChallenge | null> {
    const row = await this.database
      .prepare(
        "SELECT id,user_id,tenant_id,token_hash,expires_at,purpose FROM login_challenge WHERE token_hash=?",
      )
      .bind(tokenHash)
      .first();
    return row === null
      ? null
      : {
          id: String(row.id),
          userId: String(row.user_id),
          tenantId: row.tenant_id === null ? null : String(row.tenant_id),
          tokenHash: String(row.token_hash),
          expiresAt: new Date(String(row.expires_at)),
          purpose: row.purpose === "totpEnrollment" ? "totpEnrollment" : "totp",
        };
  }

  async saveLoginChallenge(challenge: LoginChallenge) {
    await this.database
      .prepare(
        "INSERT INTO login_challenge (id,user_id,tenant_id,token_hash,expires_at,purpose) VALUES (?,?,?,?,?,?)",
      )
      .bind(
        challenge.id,
        challenge.userId,
        challenge.tenantId,
        challenge.tokenHash,
        challenge.expiresAt.toISOString(),
        challenge.purpose,
      )
      .run();
  }

  async consumeLoginChallenge(id: string) {
    const row = await this.database
      .prepare("DELETE FROM login_challenge WHERE id=? RETURNING id")
      .bind(id)
      .first();
    return row !== null;
  }

  async deleteLoginChallengesByUserId(userId: string) {
    await this.database
      .prepare("DELETE FROM login_challenge WHERE user_id=?")
      .bind(userId)
      .run();
  }
}
