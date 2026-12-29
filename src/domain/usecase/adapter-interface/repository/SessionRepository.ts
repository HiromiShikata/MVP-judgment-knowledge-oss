import type { Session } from "../../../entity/Session.js";

export interface SessionRepository {
  findSessionByTokenHash(tokenHash: string): Promise<Session | null>;
  saveSession(session: Session): Promise<void>;
  deleteSession(tokenHash: string): Promise<void>;
  deleteSessionsByUserId(userId: string): Promise<void>;
}
