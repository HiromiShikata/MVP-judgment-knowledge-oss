import type { DocumentStatus } from "../entity/Document.js";
import type {
  JudgmentCase,
  JudgmentCaseDecider,
} from "../entity/JudgmentCase.js";
import type { Organization } from "../entity/Organization.js";
import type { PermissionCode } from "../entity/Permission.js";
import type { User } from "../entity/User.js";
import type { AppDependencies } from "./adapter-interface/ports.js";

export type DocumentExtractionStartInput = {
  tenantId: string;
  documentId: string;
  requester: { user: User; permissions: PermissionCode[] } | null;
  isDailyLimitExceeded: (error: unknown) => boolean;
  reportFailure: (error: unknown) => void;
};

export type DocumentExtractionStartResult =
  | { kind: "notFound" }
  | { kind: "registrantOrganizationRequired" }
  | { kind: "unavailable" }
  | { kind: "conflict" }
  | { kind: "extracted"; status: DocumentStatus }
  | { kind: "failed" };

export const documentExtractionStart = async (
  dependencies: AppDependencies,
  input: DocumentExtractionStartInput,
): Promise<DocumentExtractionStartResult> => {
  const { tenantId, requester } = input;
  const document = await dependencies.documentRepository.findDocumentById(
    tenantId,
    input.documentId,
  );
  if (!document) return { kind: "notFound" };
  const previousStatus = document.status;
  const previousExtractionStartedAt = document.extractionStartedAt;
  const registrantUser = document.registeredByUserId
    ? await dependencies.userRepository.findUserById(
        tenantId,
        document.registeredByUserId,
      )
    : null;
  const registrantOrganizationId = registrantUser?.organizationIds[0];
  const requesterCanManageTenants =
    requester?.permissions.includes("manageTenants") === true;
  const registrantIsSuperadmin = document.registeredByUserId
    ? document.registeredBySuperadmin === true
    : requesterCanManageTenants;
  if (
    !registrantIsSuperadmin &&
    document.registeredByUserId !== null &&
    (!registrantOrganizationId ||
      !(await dependencies.organizationRepository.findOrganizationById(
        tenantId,
        registrantOrganizationId,
      )))
  )
    return { kind: "registrantOrganizationRequired" };
  const extraction = dependencies.documentExtraction;
  if (!extraction) return { kind: "unavailable" };
  const retryEmptyReview =
    document.status === "review" &&
    (
      await dependencies.judgmentCaseRepository.listJudgmentCasesByDocument(
        tenantId,
        document.id,
      )
    ).length === 0;
  if (
    !(await dependencies.documentRepository.startDocumentExtraction(
      tenantId,
      document.id,
      new Date(),
      retryEmptyReview,
    ))
  )
    return { kind: "conflict" };
  const extractedOrganizationIds = new Set<string>();
  const grantCreatedOrganizations = async () => {
    if (
      document.registeredByUserId !== null &&
      requester &&
      !requesterCanManageTenants &&
      extractedOrganizationIds.size > 0
    ) {
      const user = await dependencies.userRepository.findUserById(
        tenantId,
        requester.user.id,
      );
      if (user) {
        user.viewableOrganizationIds = [
          ...new Set([
            ...user.viewableOrganizationIds,
            ...extractedOrganizationIds,
          ]),
        ];
        await dependencies.userRepository.updateUser(user);
      }
    }
  };
  try {
    const bytes = await dependencies.fileStorage.getFile(document.id);
    const extracted = await extraction.extractJudgmentCases({
      title: document.title,
      source:
        document.kind === "pdf" && bytes
          ? { kind: "pdf", data: bytes }
          : { kind: "url", url: document.url ?? "" },
    });
    const existing =
      await dependencies.judgmentCaseRepository.listJudgmentCasesByDocument(
        tenantId,
        document.id,
      );
    for (const item of extracted) {
      const duplicate = existing.find(
        (judgmentCase) =>
          judgmentCase.page === item.page && judgmentCase.quote === item.quote,
      );
      if (duplicate) continue;
      const organizations: JudgmentCaseDecider[] = [];
      for (const decider of item.deciders.length
        ? item.deciders
        : [{ name: "", organization: "" }]) {
        const organizationName = decider.organization.trim();
        const fallbackOrganization = organizationName
          ? null
          : await dependencies.organizationRepository.findOrganizationById(
              tenantId,
              registrantOrganizationId ?? "",
            );
        const effectiveOrganizationName =
          organizationName || fallbackOrganization?.name || "";
        if (!effectiveOrganizationName) continue;
        let organization: Organization | null =
          await dependencies.organizationRepository.findOrganizationByName(
            tenantId,
            effectiveOrganizationName,
          );
        if (!organization) {
          organization = {
            id: `org-${crypto.randomUUID()}`,
            tenantId,
            name: effectiveOrganizationName,
          };
          await dependencies.organizationRepository.saveOrganization(
            organization,
          );
          extractedOrganizationIds.add(organization.id);
        }
        organizations.push({
          id: `decider-${crypto.randomUUID()}`,
          name: decider.name,
          organizationId: organization.id,
        });
      }
      const criteriaIds: string[] = [];
      for (const name of item.criteria) {
        let criterion =
          await dependencies.judgmentCriterionRepository.findJudgmentCriterionByName(
            tenantId,
            name,
          );
        if (!criterion) {
          criterion = {
            id: `criterion-${crypto.randomUUID()}`,
            tenantId,
            name,
          };
          await dependencies.judgmentCriterionRepository.saveJudgmentCriterion(
            criterion,
          );
        }
        criteriaIds.push(criterion.id);
      }
      const saved: JudgmentCase = {
        id: `case-${crypto.randomUUID()}`,
        tenantId,
        situation: item.situation,
        decision: item.decision,
        reason: item.reason,
        quote: item.quote,
        documentId: document.id,
        page: item.page,
        decidedOn: null,
        criteriaIds,
        deciders: organizations,
        status: "review",
      };
      await dependencies.judgmentCaseRepository.saveJudgmentCase(saved);
      existing.push(saved);
    }
    await grantCreatedOrganizations();
    document.status = "review";
    await dependencies.documentRepository.updateDocument(document);
    return { kind: "extracted", status: document.status };
  } catch (error) {
    const dailyLimitExceeded = input.isDailyLimitExceeded(error);
    if (!dailyLimitExceeded) {
      input.reportFailure(error);
      document.status = "failed";
      await dependencies.documentRepository.updateDocument(document);
    } else {
      await dependencies.documentRepository.restoreDocumentExtraction(
        tenantId,
        document.id,
        previousStatus,
        previousExtractionStartedAt ?? null,
      );
    }
    await grantCreatedOrganizations();
    if (dailyLimitExceeded) throw error;
    return { kind: "failed" };
  }
};
