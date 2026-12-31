import { describe, expect, it, vi } from "vitest";
import { call, createApiFixture, loginAs } from "./testSupport/apiFixture.js";

const countListShapeCalls = async (limit: number) => {
  const fixture = await createApiFixture();
  const cookie = await loginAs(
    fixture.app,
    "admin@example.com",
    "correct-password-123",
  );
  const organization = vi.spyOn(
    fixture.dependencies.organizationRepository,
    "findOrganizationById",
  );
  const document = vi.spyOn(
    fixture.dependencies.documentRepository,
    "findDocumentById",
  );
  const attachment = vi.spyOn(
    fixture.dependencies.consultationAttachmentRepository,
    "listByJudgmentCase",
  );

  const response = await call(
    fixture.app,
    cookie,
    "GET",
    `/api/judgment-cases?limit=${limit}`,
  );
  expect(response.status).toBe(200);
  const body = await response.json();
  return {
    returned: body.items.length as number,
    organization: organization.mock.calls.length,
    document: document.mock.calls.length,
    attachment: attachment.mock.calls.length,
  };
};

describe("GET /api/judgment-cases list shaping", () => {
  it("keeps repository method calls constant as the returned case set grows", async () => {
    const small = await countListShapeCalls(1);
    const large = await countListShapeCalls(200);
    expect(small.returned).toBe(1);
    expect(large.returned).toBeGreaterThan(small.returned);
    expect(large.organization).toBe(small.organization);
    expect(large.document).toBe(small.document);
    expect(large.attachment).toBe(small.attachment);
  });

  it("keeps citation and decider organization names in the list response", async () => {
    const fixture = await createApiFixture();
    const cookie = await loginAs(
      fixture.app,
      "admin@example.com",
      "correct-password-123",
    );
    const response = await call(
      fixture.app,
      cookie,
      "GET",
      "/api/judgment-cases?limit=1",
    );
    const item = (await response.json()).items[0];
    expect(item).toMatchObject({
      citation: {
        documentId: "document-1",
        documentTitle:
          "feat: render array references and rebuild committed bin",
        page: null,
        quote: "Output for non-array references is unchanged.",
        url: expect.stringMatching(/^https:\/\//),
      },
      deciders: [
        {
          name: "entity-relation-diagram-from-ast",
          organizationName: "entity-relation-diagram-from-ast",
        },
      ],
    });
    expect(item.attachments ?? []).toEqual([]);
  });
});
