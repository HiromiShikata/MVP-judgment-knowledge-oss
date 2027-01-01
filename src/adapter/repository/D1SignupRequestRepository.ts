import type { SignupRequest } from "../../domain/entity/SignupRequest.js";
import type {
  SignupCompletion,
  SignupRequestRepository,
} from "../../domain/usecase/adapter-interface/repository/SignupRequestRepository.js";
import type {
  D1DatabaseLike,
  D1Statement,
} from "./D1JudgmentCaseRepository.js";

type SignupRequestRow = {
  id: string;
  email: string;
  token_hash: string;
  expires_at: string;
  consumed_at: string | null;
};

const toRequest = (row: SignupRequestRow): SignupRequest => ({
  id: row.id,
  email: row.email,
  tokenHash: row.token_hash,
  expiresAt: new Date(row.expires_at),
  consumedAt: row.consumed_at === null ? null : new Date(row.consumed_at),
});

export class D1SignupRequestRepository implements SignupRequestRepository {
  constructor(private readonly database: D1DatabaseLike) {}

  async findSignupRequestByTokenHash(
    tokenHash: string,
  ): Promise<SignupRequest | null> {
    const row = await this.database
      .prepare(
        "SELECT id,email,token_hash,expires_at,consumed_at FROM signup_request WHERE token_hash=?",
      )
      .bind(tokenHash)
      .first<SignupRequestRow>();
    return row === null ? null : toRequest(row);
  }

  async saveSignupRequest(request: SignupRequest): Promise<void> {
    await this.database
      .prepare(
        "INSERT INTO signup_request (id,email,token_hash,expires_at,consumed_at) VALUES (?,?,?,?,?)",
      )
      .bind(
        request.id,
        request.email,
        request.tokenHash,
        request.expiresAt.toISOString(),
        request.consumedAt?.toISOString() ?? null,
      )
      .run();
  }

  async updateSignupRequest(request: SignupRequest): Promise<void> {
    await this.database
      .prepare("UPDATE signup_request SET consumed_at=? WHERE id=?")
      .bind(request.consumedAt?.toISOString() ?? null, request.id)
      .run();
  }

  async completeSignup(completion: SignupCompletion): Promise<boolean> {
    if (!this.database.batch)
      throw new Error("D1 batch is required to complete a signup");
    const { tenant, ownerRole, user, subscription, termsAgreement } =
      completion;
    const gate = "WHERE (SELECT changes()) > 0";
    const consume = this.database
      .prepare(
        "UPDATE signup_request SET consumed_at=? WHERE token_hash=? AND consumed_at IS NULL AND expires_at>?",
      )
      .bind(
        completion.now.toISOString(),
        completion.tokenHash,
        completion.now.toISOString(),
      );
    const statements: D1Statement[] = [
      consume,
      this.database
        .prepare(
          `INSERT INTO tenant (id,name,login_methods,allowed_email_domain,totp_required) SELECT ?,?,?,?,? ${gate}`,
        )
        .bind(
          tenant.id,
          tenant.name,
          JSON.stringify(tenant.loginMethods),
          tenant.allowedEmailDomain,
          tenant.totpRequired ? 1 : 0,
        ),
      this.database
        .prepare(
          `INSERT INTO role (id,tenant_id,name,kind,permissions) SELECT ?,?,?,?,? ${gate}`,
        )
        .bind(
          ownerRole.id,
          ownerRole.tenantId,
          ownerRole.name,
          ownerRole.kind,
          JSON.stringify(ownerRole.permissions),
        ),
      this.database
        .prepare(
          `INSERT INTO user_account (id,tenant_id,email,name,password_hash,status) SELECT ?,?,?,?,?,? ${gate}`,
        )
        .bind(
          user.id,
          user.tenantId,
          user.email,
          user.name,
          user.passwordHash,
          user.status,
        ),
      this.database
        .prepare(`INSERT INTO user_role (user_id,role_id) SELECT ?,? ${gate}`)
        .bind(user.id, ownerRole.id),
      this.database
        .prepare(
          `INSERT INTO tenant_subscription (tenant_id,plan_code,status,stripe_customer_id,stripe_subscription_id,current_period_start,current_period_end,cancel_at_period_end,started_at,ended_at,data_deleted_at) SELECT ?,?,?,?,?,?,?,?,?,?,? ${gate}`,
        )
        .bind(
          subscription.tenantId,
          subscription.planCode,
          subscription.status,
          subscription.stripeCustomerId,
          subscription.stripeSubscriptionId,
          subscription.currentPeriodStart?.toISOString() ?? null,
          subscription.currentPeriodEnd?.toISOString() ?? null,
          subscription.cancelAtPeriodEnd ? 1 : 0,
          subscription.startedAt?.toISOString() ?? null,
          subscription.endedAt?.toISOString() ?? null,
          subscription.dataDeletedAt?.toISOString() ?? null,
        ),
      this.database
        .prepare(
          `INSERT INTO terms_agreement (id,tenant_id,user_id,terms_of_service_version,privacy_policy_version,agreed_at) SELECT ?,?,?,?,?,? ${gate}`,
        )
        .bind(
          termsAgreement.id,
          termsAgreement.tenantId,
          termsAgreement.userId,
          termsAgreement.termsOfServiceVersion,
          termsAgreement.privacyPolicyVersion,
          termsAgreement.agreedAt.toISOString(),
        ),
    ];
    const [consumed] = (await this.database.batch(statements)) as {
      meta: { changes: number };
    }[];
    return consumed?.meta.changes === 1;
  }
}
