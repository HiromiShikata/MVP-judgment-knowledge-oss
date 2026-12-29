import type { LoginChallenge } from "../../../entity/LoginChallenge.js";

export interface LoginChallengeRepository {
  findLoginChallengeByTokenHash(
    tokenHash: string,
  ): Promise<LoginChallenge | null>;
  saveLoginChallenge(challenge: LoginChallenge): Promise<void>;
  consumeLoginChallenge(id: string): Promise<boolean>;
  deleteLoginChallengesByUserId(userId: string): Promise<void>;
}
