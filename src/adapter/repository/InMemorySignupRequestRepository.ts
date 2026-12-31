import type { SignupRequest } from "../../domain/entity/SignupRequest.js";
import type { RoleRepository } from "../../domain/usecase/adapter-interface/repository/RoleRepository.js";
import type {
  SignupCompletion,
  SignupRequestRepository,
} from "../../domain/usecase/adapter-interface/repository/SignupRequestRepository.js";
import type { TenantRepository } from "../../domain/usecase/adapter-interface/repository/TenantRepository.js";
import type { TenantSubscriptionRepository } from "../../domain/usecase/adapter-interface/repository/TenantSubscriptionRepository.js";
import type { TermsAgreementRepository } from "../../domain/usecase/adapter-interface/repository/TermsAgreementRepository.js";
import type { UserRepository } from "../../domain/usecase/adapter-interface/repository/UserRepository.js";

export type SignupCompletionStores = {
  tenantRepository: TenantRepository;
  roleRepository: RoleRepository;
  userRepository: UserRepository;
  tenantSubscriptionRepository: TenantSubscriptionRepository;
  termsAgreementRepository: TermsAgreementRepository;
};

export class InMemorySignupRequestRepository
  implements SignupRequestRepository
{
  constructor(
    private readonly requests: SignupRequest[] = [],
    private readonly stores: SignupCompletionStores | null = null,
  ) {}

  async findSignupRequestByTokenHash(tokenHash: string) {
    return (
      this.requests.find((request) => request.tokenHash === tokenHash) ?? null
    );
  }

  async saveSignupRequest(request: SignupRequest) {
    this.requests.push(request);
  }

  async updateSignupRequest(request: SignupRequest) {
    const index = this.requests.findIndex((item) => item.id === request.id);
    if (index < 0) throw new Error("SignupRequest not found");
    this.requests[index] = request;
  }

  async completeSignup(completion: SignupCompletion) {
    const index = this.requests.findIndex(
      (request) =>
        request.tokenHash === completion.tokenHash &&
        request.consumedAt === null &&
        request.expiresAt.getTime() > completion.now.getTime(),
    );
    if (index < 0) return false;
    if (this.stores === null)
      throw new Error("SignupCompletion stores are not configured");
    this.requests[index] = {
      ...this.requests[index],
      consumedAt: completion.now,
    };
    await this.stores.tenantRepository.saveTenant(completion.tenant);
    await this.stores.roleRepository.saveRole(completion.ownerRole);
    await this.stores.userRepository.saveUser(completion.user);
    await this.stores.tenantSubscriptionRepository.saveTenantSubscription(
      completion.subscription,
    );
    await this.stores.termsAgreementRepository.saveTermsAgreement(
      completion.termsAgreement,
    );
    return true;
  }
}
