import type { Session } from "../../domain/entity/Session.js";
import type { SessionRepository } from "../../domain/usecase/adapter-interface/repository/SessionRepository.js";
import type { D1DatabaseLike } from "./D1JudgmentCaseRepository.js";
export class D1SessionRepository implements SessionRepository {
  constructor(private readonly database: D1DatabaseLike) {}
  async findSessionByTokenHash(tokenHash: string) {
    const row = await this.database
      .prepare(
        "SELECT token_hash,user_id,tenant_id,expires_at FROM session WHERE token_hash=?",
      )
      .bind(tokenHash)
      .first();
    if (row === null) {
      const counts = await this.database
        .prepare(
          "SELECT (SELECT COUNT(*) FROM session) AS sessions, (SELECT COUNT(*) FROM user_account) AS users, (SELECT COUNT(*) FROM tenant) AS tenants, (SELECT COUNT(*) FROM judgment_case) AS cases",
        )
        .bind()
        .first();
      console.log(
        `DIAG miss hash=${tokenHash.slice(0, 8)} counts=${JSON.stringify(counts)} at=${new Date().toISOString()}`,
      );
    }
    return row === null
      ? null
      : {
          tokenHash: String(row.token_hash),
          userId: String(row.user_id),
          tenantId: row.tenant_id === null ? null : String(row.tenant_id),
          expiresAt: String(row.expires_at),
        };
  }
  async saveSession(session: Session) {
    await this.database
      .prepare(
        "INSERT OR REPLACE INTO session (token_hash,user_id,tenant_id,expires_at) VALUES (?,?,?,?)",
      )
      .bind(
        session.tokenHash,
        session.userId,
        session.tenantId,
        session.expiresAt,
      )
      .run();
    const savedCounts = await this.database
      .prepare(
        "SELECT (SELECT COUNT(*) FROM session) AS sessions, (SELECT COUNT(*) FROM user_account) AS users, (SELECT COUNT(*) FROM tenant) AS tenants",
      )
      .first();
    console.log(`DIAG savecount=${JSON.stringify(savedCounts)}`);
    console.log(
      `DIAG save hash=${session.tokenHash.slice(0, 8)} user=${session.userId} exp=${session.expiresAt} at=${new Date().toISOString()}`,
    );
  }
  async deleteSession(tokenHash: string) {
    await this.database
      .prepare("DELETE FROM session WHERE token_hash=?")
      .bind(tokenHash)
      .run();
    console.log(
      `DIAG delete hash=${tokenHash.slice(0, 8)} at=${new Date().toISOString()}`,
    );
  }
}
