import type { Role } from "../../../entity/Role.js";
import type { SignupRequest } from "../../../entity/SignupRequest.js";
import type { Tenant } from "../../../entity/Tenant.js";
import type { TenantSubscription } from "../../../entity/TenantSubscription.js";
import type { User } from "../../../entity/User.js";

export type SignupCompletion = {
  tokenHash: string;
  now: Date;
  tenant: Tenant;
  ownerRole: Role;
  user: User;
  subscription: TenantSubscription;
};

export interface SignupRequestRepository {
  findSignupRequestByTokenHash(
    tokenHash: string,
  ): Promise<SignupRequest | null>;
  saveSignupRequest(request: SignupRequest): Promise<void>;
  updateSignupRequest(request: SignupRequest): Promise<void>;
  completeSignup(completion: SignupCompletion): Promise<boolean>;
}
