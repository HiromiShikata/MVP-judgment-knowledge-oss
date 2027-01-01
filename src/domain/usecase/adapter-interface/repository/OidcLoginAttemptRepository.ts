import type { OidcLoginAttempt } from "../../../entity/OidcLoginAttempt.js";

export interface OidcLoginAttemptRepository {
  findOidcLoginAttemptByStateHash(
    stateHash: string,
  ): Promise<OidcLoginAttempt | null>;
  saveOidcLoginAttempt(attempt: OidcLoginAttempt): Promise<void>;
  deleteOidcLoginAttempt(stateHash: string): Promise<void>;
  consumeOidcLoginAttempt(
    stateHash: string,
    now: Date,
  ): Promise<OidcLoginAttempt | null>;
}
