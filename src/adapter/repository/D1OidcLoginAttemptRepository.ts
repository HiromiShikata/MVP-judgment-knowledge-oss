import type { OidcLoginAttempt } from "../../domain/entity/OidcLoginAttempt.js";
import type { OidcLoginAttemptRepository } from "../../domain/usecase/adapter-interface/repository/OidcLoginAttemptRepository.js";
import type { D1DatabaseLike } from "./D1JudgmentCaseRepository.js";

export class D1OidcLoginAttemptRepository
  implements OidcLoginAttemptRepository
{
  constructor(private readonly database: D1DatabaseLike) {}

  async findOidcLoginAttemptByStateHash(
    stateHash: string,
  ): Promise<OidcLoginAttempt | null> {
    const row = await this.database
      .prepare(
        "SELECT state_hash,tenant_id,nonce,code_verifier,expires_at FROM oidc_login_attempt WHERE state_hash=?",
      )
      .bind(stateHash)
      .first();
    return row ? toAttempt(row) : null;
  }

  async saveOidcLoginAttempt(attempt: OidcLoginAttempt): Promise<void> {
    await this.database
      .prepare(
        "INSERT INTO oidc_login_attempt (state_hash,tenant_id,nonce,code_verifier,expires_at) VALUES (?,?,?,?,?)",
      )
      .bind(
        attempt.stateHash,
        attempt.tenantId,
        attempt.nonce,
        attempt.codeVerifier,
        attempt.expiresAt.toISOString(),
      )
      .run();
  }

  async deleteOidcLoginAttempt(stateHash: string): Promise<void> {
    await this.database
      .prepare("DELETE FROM oidc_login_attempt WHERE state_hash=?")
      .bind(stateHash)
      .run();
  }

  async consumeOidcLoginAttempt(
    stateHash: string,
    now: Date,
  ): Promise<OidcLoginAttempt | null> {
    const row = await this.database
      .prepare(
        "DELETE FROM oidc_login_attempt WHERE state_hash=? AND expires_at>? RETURNING state_hash,tenant_id,nonce,code_verifier,expires_at",
      )
      .bind(stateHash, now.toISOString())
      .first();
    return row ? toAttempt(row) : null;
  }
}

const toAttempt = (row: Record<string, unknown>): OidcLoginAttempt => ({
  stateHash: String(row.state_hash),
  tenantId: String(row.tenant_id),
  nonce: String(row.nonce),
  codeVerifier: String(row.code_verifier),
  expiresAt: new Date(String(row.expires_at)),
});
