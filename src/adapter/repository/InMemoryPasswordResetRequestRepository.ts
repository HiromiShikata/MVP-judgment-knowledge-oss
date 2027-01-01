import type { PasswordResetRequest } from "../../domain/entity/PasswordResetRequest.js";
import type { PasswordResetRequestRepository } from "../../domain/usecase/adapter-interface/repository/PasswordResetRequestRepository.js";

export class InMemoryPasswordResetRequestRepository
  implements PasswordResetRequestRepository
{
  constructor(private readonly requests: PasswordResetRequest[] = []) {}

  async findPasswordResetRequestByTokenHash(tokenHash: string) {
    return (
      this.requests.find((request) => request.tokenHash === tokenHash) ?? null
    );
  }

  async savePasswordResetRequest(request: PasswordResetRequest) {
    this.requests.push(request);
  }

  async invalidateOpenPasswordResetRequests(userId: string, at: Date) {
    for (const request of this.requests)
      if (request.userId === userId && request.consumedAt === null)
        request.consumedAt = at;
  }

  async consumePasswordResetRequest(id: string, at: Date) {
    const request = this.requests.find((item) => item.id === id);
    if (!request || request.consumedAt !== null) return false;
    request.consumedAt = at;
    return true;
  }
}
