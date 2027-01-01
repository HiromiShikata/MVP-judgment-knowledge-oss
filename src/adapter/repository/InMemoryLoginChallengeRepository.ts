import type { LoginChallenge } from "../../domain/entity/LoginChallenge.js";
import type { LoginChallengeRepository } from "../../domain/usecase/adapter-interface/repository/LoginChallengeRepository.js";

export class InMemoryLoginChallengeRepository
  implements LoginChallengeRepository
{
  constructor(private readonly challenges: LoginChallenge[] = []) {}

  async findLoginChallengeByTokenHash(tokenHash: string) {
    return (
      this.challenges.find((challenge) => challenge.tokenHash === tokenHash) ??
      null
    );
  }

  async saveLoginChallenge(challenge: LoginChallenge) {
    this.challenges.push(challenge);
  }

  async consumeLoginChallenge(id: string) {
    const index = this.challenges.findIndex((challenge) => challenge.id === id);
    if (index < 0) return false;
    this.challenges.splice(index, 1);
    return true;
  }

  async deleteLoginChallengesByUserId(userId: string) {
    for (let index = this.challenges.length - 1; index >= 0; index--)
      if (this.challenges[index].userId === userId)
        this.challenges.splice(index, 1);
  }
}
