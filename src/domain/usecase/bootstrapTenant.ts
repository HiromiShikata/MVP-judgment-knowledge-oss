import type { SeedJudgmentCaseFile } from "../seed/SeedJudgmentCaseFile.js";
import type {
  AppDependencies,
  PermissionCode,
} from "./adapter-interface/ports.js";
export const bootstrapTenant = async (
  d: AppDependencies,
  input: {
    tenantId: string;
    tenantName: string;
    loginMethods: ("google" | "password")[];
    superAdmin: { email: string; name: string; password: string };
    ownerUser?: { email: string; name: string; password: string };
    seedJudgmentCases: SeedJudgmentCaseFile[];
  },
): Promise<{ tenantId: string }> => {
  if ((await d.tenantRepository.findTenantById(input.tenantId)) !== null)
    return { tenantId: input.tenantId };
  const all: PermissionCode[] = [
    "viewJudgmentCases",
    "viewJudgmentCriteria",
    "consult",
    "recordJudgment",
    "registerDocuments",
    "manageUsers",
    "manageOrganizations",
    "manageTenantSettings",
    "manageSubscription",
    "viewAuditLog",
    "exportTenantData",
  ];
  await d.tenantRepository.saveTenant({
    id: input.tenantId,
    name: input.tenantName,
    loginMethods: [...input.loginMethods],
    allowedEmailDomain: null,
    totpRequired: false,
  });
  const owner = {
    id: `role-owner-${input.tenantId}`,
    name: "Owner",
    kind: "owner" as const,
    permissions: all,
    tenantId: input.tenantId,
  };
  await d.roleRepository.saveRole(owner);
  if ((await d.roleRepository.findRoleById(null, "role-superAdmin")) === null)
    await d.roleRepository.saveRole({
      id: "role-superAdmin",
      name: "SuperAdmin",
      kind: "superAdmin",
      permissions: ["manageTenants"],
      tenantId: null,
    });
  if (
    (await d.userRepository.findUserByIdInAnyTenant("user-superAdmin")) === null
  )
    await d.userRepository.saveUser({
      id: "user-superAdmin",
      email: input.superAdmin.email,
      name: input.superAdmin.name,
      passwordHash: await d.passwordHasher.hash(input.superAdmin.password),
      status: "active",
      tenantId: null,
      roleIds: ["role-superAdmin"],
      organizationIds: [],
      viewableOrganizationIds: [],
    });
  const organizationIds = new Set<string>();
  const documentIdsByUrl = new Map<string, string>();
  for (const [caseIndex, item] of input.seedJudgmentCases.entries()) {
    let documentId = documentIdsByUrl.get(item.sourceUrl);
    if (documentId === undefined) {
      documentId = `document-${documentIdsByUrl.size + 1}`;
      documentIdsByUrl.set(item.sourceUrl, documentId);
      await d.documentRepository.saveDocument({
        id: documentId,
        tenantId: input.tenantId,
        title: item.sourceTitle,
        kind: "url",
        url: item.sourceUrl,
        pageCount: null,
        status: "extracted",
      });
    }
    let org = await d.organizationRepository.findOrganizationByName(
      input.tenantId,
      item.organization,
    );
    if (!org) {
      org = {
        id: `org-${input.tenantId}-${item.organization}`,
        tenantId: input.tenantId,
        name: item.organization,
      };
      await d.organizationRepository.saveOrganization(org);
    }
    organizationIds.add(org.id);
    const criterionIds: string[] = [];
    for (const name of item.criteria) {
      let criterion =
        await d.judgmentCriterionRepository.findJudgmentCriterionByName(
          input.tenantId,
          name,
        );
      if (!criterion) {
        criterion = {
          id: `criterion-${input.tenantId}-${name}`,
          tenantId: input.tenantId,
          name,
        };
        await d.judgmentCriterionRepository.saveJudgmentCriterion(criterion);
      }
      criterionIds.push(criterion.id);
    }
    await d.judgmentCaseRepository.saveJudgmentCase({
      id: `case-${caseIndex + 1}`,
      tenantId: input.tenantId,
      situation: item.situation,
      decision: item.decision,
      reason: item.reason,
      quote: item.quote,
      documentId,
      page: null,
      decidedOn: item.date,
      criteriaIds: criterionIds,
      deciders: [
        {
          id: `decider-${caseIndex + 1}`,
          name: item.organization,
          organizationId: org.id,
        },
      ],
      status: "extracted",
    });
  }
  if (input.ownerUser) {
    await d.userRepository.saveUser({
      id: `user-owner-${input.tenantId}`,
      email: input.ownerUser.email,
      name: input.ownerUser.name,
      passwordHash: await d.passwordHasher.hash(input.ownerUser.password),
      status: "active",
      tenantId: input.tenantId,
      roleIds: [owner.id],
      organizationIds: [],
      viewableOrganizationIds: [...organizationIds],
    });
  }
  return { tenantId: input.tenantId };
};
