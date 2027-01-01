import type { PasswordResetRequest } from "../../../entity/PasswordResetRequest.js";

export interface PasswordResetRequestRepository {
  findPasswordResetRequestByTokenHash(
    tokenHash: string,
  ): Promise<PasswordResetRequest | null>;
  savePasswordResetRequest(request: PasswordResetRequest): Promise<void>;
  invalidateOpenPasswordResetRequests(userId: string, at: Date): Promise<void>;
  consumePasswordResetRequest(id: string, at: Date): Promise<boolean>;
}
