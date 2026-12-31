import { ForbiddenError } from "../entity/DomainError.js";
import type { AppDependencies } from "./adapter-interface/ports.js";
import { authenticate } from "./sessionAuth.js";
export const organizationList = async (
  dependencies: AppDependencies,
  token: string,
  query: string,
  limit: number,
  offset: number,
) => {
  const auth = await authenticate(dependencies, token);
  const tenantId = auth.session.tenantId;
  if (!tenantId) throw new ForbiddenError();
  const manage =
    auth.permissions.includes("manageOrganizations") ||
    auth.permissions.includes("manageUsers") ||
    auth.permissions.includes("manageTenants");
  if (
    !manage &&
    !auth.permissions.includes("consult") &&
    !auth.permissions.includes("viewJudgmentCases")
  )
    throw new ForbiddenError();
  const page = await dependencies.organizationRepository.listOrganizations({
    tenantId,
    viewableOrganizationIds: manage ? null : auth.user.viewableOrganizationIds,
    query,
    limit,
    offset,
  });
  const judgmentCases =
    await dependencies.judgmentCaseRepository.listJudgmentCases({
      tenantId,
      viewableOrganizationIds: manage
        ? null
        : auth.user.viewableOrganizationIds,
      organizationId: null,
      criterionId: null,
      documentId: null,
      query: "",
      limit: 10000,
      offset: 0,
    });
  const documents = await dependencies.documentRepository.listDocuments({
    tenantId,
    status: null,
    query: "",
    limit: 10000,
    offset: 0,
  });
  const documentsById = new Map(
    documents.items.map((document) => [document.id, document]),
  );
  const items = await Promise.all(
    page.items.map(async (organization) => ({
      id: organization.id,
      name: organization.name,
      userCount:
        await dependencies.organizationRepository.countOrganizationUsers(
          organization.id,
        ),
      judgmentCaseCount:
        await dependencies.organizationRepository.countOrganizationJudgmentCases(
          organization.id,
        ),
      documentTitles: [
        ...new Set(
          judgmentCases.items
            .filter((judgmentCase) =>
              judgmentCase.deciders.some(
                (decider) => decider.organizationId === organization.id,
              ),
            )
            .map((judgmentCase) =>
              judgmentCase.documentId
                ? documentsById.get(judgmentCase.documentId)?.title
                : null,
            )
            .filter(
              (title): title is string => title !== undefined && title !== null,
            ),
        ),
      ].sort(),
    })),
  );
  return { items, total: page.total };
};
