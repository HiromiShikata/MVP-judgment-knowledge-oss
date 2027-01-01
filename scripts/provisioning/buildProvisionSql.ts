import { Pbkdf2PasswordHasher } from "../../src/adapter/security/Pbkdf2PasswordHasher.js";
import type { SeedJudgmentCaseFile } from "../../src/domain/seed/SeedJudgmentCaseFile.js";
import {
  provisionOrganizationId,
  seedRecordIds,
} from "../../src/domain/seed/seedRecordIds.js";
import type { PasswordHasher } from "../../src/domain/usecase/adapter-interface/PasswordHasher.js";
import type { AppDependencies } from "../../src/domain/usecase/adapter-interface/ports.js";
import { bootstrapTenant } from "../../src/domain/usecase/bootstrapTenant.js";
import { toSqlLiteral } from "./sqlLiteral.js";

type RecordedStatement = { sql: string; values: unknown[] };

const insertStatementPattern = /^\s*INSERT(?:\s+OR\s+IGNORE)?\s+INTO\s+/i;

const toProvisionSqlLiteral = (
  value: string | number | boolean | null,
): string => {
  const literal = toSqlLiteral(value);
  return typeof value === "string"
    ? literal.split(";").join("' || char(59) || '")
    : literal;
};

const createRecorder = () => {
  const statements: RecordedStatement[] = [];
  const prepare = (sql: string) => {
    const statement: RecordedStatement = { sql, values: [] };
    statements.push(statement);
    const bindValues = (...values: unknown[]) => {
      statement.values = values;
      const findRow = (): Record<string, unknown> | null => {
        if (sql.includes("FROM organization WHERE tenant_id=? AND name=?")) {
          const found = statements.find(
            (item) =>
              item.sql.startsWith("INSERT INTO organization") &&
              item.values[1] === values[0] &&
              item.values[2] === values[1],
          );
          return found
            ? {
                id: found.values[0],
                tenant_id: found.values[1],
                name: found.values[2],
              }
            : null;
        }
        if (
          sql.includes("FROM judgment_criterion WHERE tenant_id=? AND name=?")
        ) {
          const found = statements.find(
            (item) =>
              item.sql.startsWith("INSERT INTO judgment_criterion") &&
              item.values[1] === values[0] &&
              item.values[2] === values[1],
          );
          return found
            ? {
                id: found.values[0],
                tenant_id: found.values[1],
                name: found.values[2],
              }
            : null;
        }
        return null;
      };
      const first = async <T = Record<string, unknown>>(): Promise<T | null> =>
        findRow() as T | null;
      return {
        run: async () => ({ success: true }),
        first,
        all: async () => ({ results: [] }),
        bind: (...nextValues: unknown[]) => bindValues(...nextValues),
      };
    };
    return {
      bind: bindValues,
      run: async () => ({ success: true }),
      first: async () => null,
      all: async () => ({ results: [] }),
    };
  };
  const database = {
    prepare,
    batch: async (items: Array<{ run: () => Promise<unknown> }>) => {
      for (const item of items) await item.run();
      return [];
    },
  };
  return { database, statements };
};

export type ProvisionInput = {
  tenantId: string;
  tenantName: string;
  superAdmin: { email: string; name: string; password: string };
  owner: { email: string; name: string; password: string };
  member: { email: string; name: string; password: string };
  organizationName?: string;
};

export const buildProvisionSql = async (
  input: ProvisionInput,
  seedJudgmentCases: SeedJudgmentCaseFile[],
  passwordHasher: PasswordHasher = new Pbkdf2PasswordHasher(),
): Promise<string> => {
  const recorder = createRecorder();
  const dependencies = {
    passwordHasher,
    userRepository: new (
      await import("../../src/adapter/repository/D1UserRepository.js")
    ).D1UserRepository(recorder.database),
    roleRepository: new (
      await import("../../src/adapter/repository/D1RoleRepository.js")
    ).D1RoleRepository(recorder.database),
    tenantRepository: new (
      await import("../../src/adapter/repository/D1TenantRepository.js")
    ).D1TenantRepository(recorder.database),
    sessionRepository: {} as AppDependencies["sessionRepository"],
    organizationRepository: new (
      await import("../../src/adapter/repository/D1OrganizationRepository.js")
    ).D1OrganizationRepository(recorder.database),
    judgmentCaseRepository: new (
      await import("../../src/adapter/repository/D1JudgmentCaseRepository.js")
    ).D1JudgmentCaseRepository(recorder.database),
    judgmentCriterionRepository: new (
      await import(
        "../../src/adapter/repository/D1JudgmentCriterionRepository.js"
      )
    ).D1JudgmentCriterionRepository(recorder.database),
    documentRepository: new (
      await import("../../src/adapter/repository/D1DocumentRepository.js")
    ).D1DocumentRepository(recorder.database),
    consultationRepository: {} as AppDependencies["consultationRepository"],
    consultationAttachmentRepository:
      {} as AppDependencies["consultationAttachmentRepository"],
    fileStorage: {} as AppDependencies["fileStorage"],
    documentExtraction: null,
    consultationMatching: null,
    googleLogin: null,
    auditLogEntryRepository: {} as AppDependencies["auditLogEntryRepository"],
    clock: {} as AppDependencies["clock"],
    contactEmail: null,
    errorNotificationRepository:
      {} as AppDependencies["errorNotificationRepository"],
    legalDocuments: {} as AppDependencies["legalDocuments"],
    loginChallengeRepository: {} as AppDependencies["loginChallengeRepository"],
    mail: null,
    oidc: null,
    oidcLoginAttemptRepository:
      {} as AppDependencies["oidcLoginAttemptRepository"],
    paidSaas: {} as AppDependencies["paidSaas"],
    passwordResetRequestRepository:
      {} as AppDependencies["passwordResetRequestRepository"],
    payment: null,
    secretCipher: null,
    signupRequestRepository: {} as AppDependencies["signupRequestRepository"],
    stripeWebhookEventRepository:
      {} as AppDependencies["stripeWebhookEventRepository"],
    tenantData: {} as AppDependencies["tenantData"],
    tenantOidcConnectionRepository:
      {} as AppDependencies["tenantOidcConnectionRepository"],
    tenantSubscriptionRepository:
      {} as AppDependencies["tenantSubscriptionRepository"],
    tenantUsageRepository: {} as AppDependencies["tenantUsageRepository"],
    termsAgreementRepository: {} as AppDependencies["termsAgreementRepository"],
    tokenGenerator: {} as AppDependencies["tokenGenerator"],
    userTotpFactorRepository: {} as AppDependencies["userTotpFactorRepository"],
  } satisfies AppDependencies;
  await bootstrapTenant(dependencies, {
    tenantId: input.tenantId,
    tenantName: input.tenantName,
    loginMethods: ["password"],
    superAdmin: input.superAdmin,
    ownerUser: input.owner,
    seedJudgmentCases,
    provisionOrganizationName: input.organizationName,
  });
  const memberRoleId = `role-member-${input.tenantId}`;
  await dependencies.roleRepository.saveRole({
    id: memberRoleId,
    name: "閲覧・相談・判断記録",
    kind: "custom",
    permissions: [
      "viewJudgmentCases",
      "viewJudgmentCriteria",
      "consult",
      "recordJudgment",
    ],
    tenantId: input.tenantId,
  });
  const organizationIds =
    input.organizationName !== undefined
      ? [provisionOrganizationId(input.tenantId, input.organizationName)]
      : [];
  const viewableOrganizationIds = seedRecordIds(
    input.tenantId,
    seedJudgmentCases,
    input.organizationName,
  ).organizationIds;
  await dependencies.userRepository.saveUser({
    id: "user-member",
    email: input.member.email,
    name: input.member.name,
    passwordHash: await dependencies.passwordHasher.hash(input.member.password),
    status: "active",
    tenantId: input.tenantId,
    roleIds: [memberRoleId],
    organizationIds,
    viewableOrganizationIds,
  });
  const statements = recorder.statements
    .filter((statement) => insertStatementPattern.test(statement.sql))
    .map((statement) => {
      let valueIndex = 0;
      const sql = statement.sql.replaceAll("?", () => {
        const value = statement.values[valueIndex++];
        if (
          typeof value === "string" ||
          typeof value === "number" ||
          typeof value === "boolean" ||
          value === null
        )
          return toProvisionSqlLiteral(value);
        throw new Error("Unsupported SQL value");
      });
      return `${sql}${/^INSERT INTO user_account/i.test(sql) ? " RETURNING 'pbkdf2'" : ""};`;
    })
    .join("\n");
  if (input.organizationName !== undefined) {
    return statements;
  }
  return statements;
};
