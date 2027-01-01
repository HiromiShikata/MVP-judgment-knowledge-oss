import type { Session } from "../../domain/entity/Session.js";
import type { SessionRepository } from "../../domain/usecase/adapter-interface/repository/SessionRepository.js";

export class InMemorySessionRepository implements SessionRepository {
  private readonly sessions: Map<
    string,
    { userId: string; tenantId: string | null; expiresAt: string }
  >;

  constructor(
    sessions: Map<
      string,
      { userId: string; tenantId: string | null; expiresAt: string }
    > = new Map(),
  ) {
    this.sessions = sessions;
  }

  async findSessionByTokenHash(tokenHash: string): Promise<Session | null> {
    const session = this.sessions.get(tokenHash);
    return session === undefined ? null : { tokenHash, ...session };
  }

  async saveSession(session: Session): Promise<void> {
    this.sessions.set(session.tokenHash, {
      userId: session.userId,
      tenantId: session.tenantId,
      expiresAt: session.expiresAt,
    });
  }

  async deleteSession(tokenHash: string): Promise<void> {
    this.sessions.delete(tokenHash);
  }

  async deleteSessionsByUserId(userId: string): Promise<void> {
    for (const [tokenHash, session] of this.sessions)
      if (session.userId === userId) this.sessions.delete(tokenHash);
  }
}
