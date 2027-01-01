import { describe, expect, it } from "vitest";
import type { ConsultationAttachment } from "../../domain/entity/ConsultationAttachment.js";
import { InMemoryTenantData } from "./InMemoryTenantData.js";

const attachmentOf = (
  id: string,
  tenantId: string,
): ConsultationAttachment => ({
  id,
  tenantId,
  consultationId: `consultation-${id}`,
  judgmentCaseId: null,
  kind: "csv",
  fileName: `架空工房-${id}.csv`,
  mediaType: "text/csv",
  byteSize: 12,
  storageKey: `attachments/${tenantId}/${id}`,
  createdAt: "2026-01-05T00:00:00.000Z",
});

const tenantDataWith = (
  consultationAttachments: ConsultationAttachment[],
): InMemoryTenantData =>
  new InMemoryTenantData({
    tenants: [],
    users: [],
    roles: [],
    organizations: [],
    documents: [],
    judgmentCases: [],
    consultations: [],
    consultationAttachments,
  });

describe("InMemoryTenantData consultation attachments", () => {
  it.each([
    {
      name: "the attachment rows of the tenant are exported",
      tenantId: "tenant-1",
      expectedIds: ["attachment-1", "attachment-3"],
    },
    {
      name: "the attachment rows of another tenant are not exported",
      tenantId: "tenant-2",
      expectedIds: ["attachment-2"],
    },
    {
      name: "a tenant without attachments exports no attachment row",
      tenantId: "tenant-3",
      expectedIds: [],
    },
  ])("$name", async ({ tenantId, expectedIds }) => {
    const tenantData = tenantDataWith([
      attachmentOf("attachment-1", "tenant-1"),
      attachmentOf("attachment-2", "tenant-2"),
      attachmentOf("attachment-3", "tenant-1"),
    ]);
    const exported = await tenantData.exportAll(tenantId);
    expect(exported.consultation_attachment).toEqual(
      expectedIds.map((id) => expect.objectContaining({ id })),
    );
  });

  it("never exports the storage key of an attachment", async () => {
    const tenantData = tenantDataWith([
      attachmentOf("attachment-1", "tenant-1"),
    ]);
    const exported = await tenantData.exportAll("tenant-1");
    expect(JSON.stringify(exported)).not.toContain("storageKey");
    expect(JSON.stringify(exported)).not.toContain("attachments/tenant-1");
  });

  it("deletes only the attachment rows of the deleted tenant", async () => {
    const tenantData = tenantDataWith([
      attachmentOf("attachment-1", "tenant-1"),
      attachmentOf("attachment-2", "tenant-2"),
    ]);
    await tenantData.deleteAll("tenant-1");
    expect(
      (await tenantData.exportAll("tenant-1")).consultation_attachment,
    ).toEqual([]);
    expect(
      (await tenantData.exportAll("tenant-2")).consultation_attachment,
    ).toEqual([expect.objectContaining({ id: "attachment-2" })]);
  });
});
