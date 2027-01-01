import type { PasswordResetRequest } from "../../domain/entity/PasswordResetRequest.js";
import type { PasswordResetRequestRepository } from "../../domain/usecase/adapter-interface/repository/PasswordResetRequestRepository.js";
import type { D1DatabaseLike } from "./D1JudgmentCaseRepository.js";

export class D1PasswordResetRequestRepository
  implements PasswordResetRequestRepository
{
  constructor(private readonly database: D1DatabaseLike) {}

  async findPasswordResetRequestByTokenHash(
    tokenHash: string,
  ): Promise<PasswordResetRequest | null> {
    const row = await this.database
      .prepare(
        "SELECT id,user_id,token_hash,expires_at,consumed_at FROM password_reset_request WHERE token_hash=?",
      )
      .bind(tokenHash)
      .first();
    return row === null
      ? null
      : {
          id: String(row.id),
          userId: String(row.user_id),
          tokenHash: String(row.token_hash),
          expiresAt: new Date(String(row.expires_at)),
          consumedAt:
            row.consumed_at === null ? null : new Date(String(row.consumed_at)),
        };
  }

  async savePasswordResetRequest(request: PasswordResetRequest) {
    await this.database
      .prepare(
        "INSERT INTO password_reset_request (id,user_id,token_hash,expires_at,consumed_at) VALUES (?,?,?,?,?)",
      )
      .bind(
        request.id,
        request.userId,
        request.tokenHash,
        request.expiresAt.toISOString(),
        request.consumedAt?.toISOString() ?? null,
      )
      .run();
  }

  async invalidateOpenPasswordResetRequests(userId: string, at: Date) {
    await this.database
      .prepare(
        "UPDATE password_reset_request SET consumed_at=? WHERE user_id=? AND consumed_at IS NULL",
      )
      .bind(at.toISOString(), userId)
      .run();
  }

  async consumePasswordResetRequest(id: string, at: Date) {
    const row = await this.database
      .prepare(
        "UPDATE password_reset_request SET consumed_at=? WHERE id=? AND consumed_at IS NULL AND expires_at>? RETURNING id",
      )
      .bind(at.toISOString(), id, at.toISOString())
      .first();
    return row !== null;
  }
}
