import { beforeAll, describe, expect, it, vi } from "vitest";
import {
  call,
  createApiFixture,
  createUserWithPermissions,
  loginAs,
} from "./testSupport/apiFixture.js";

const organization = "sample-lint-rules";
const permissions = ["consult", "recordJudgment", "viewJudgmentCases"];

const createConsultationUser = async (
  email: string,
  viewable = [organization],
) => {
  const { app } = await createApiFixture();
  const adminCookie = await loginAs(
    app,
    "admin@example.com",
    "correct-password-123",
  );
  const userCookie = await createUserWithPermissions(app, adminCookie, {
    email,
    permissions,
    viewableOrganizationNames: viewable,
    organizationNames: [organization],
  });
  return { app, userCookie, adminCookie };
};

const png = (width = 1, body = new Uint8Array([0])) => {
  const bytes = new Uint8Array(24 + body.length);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
  new DataView(bytes.buffer).setUint32(16, width);
  new DataView(bytes.buffer).setUint32(20, 1);
  bytes.set(body, 24);
  return bytes;
};

const csv = new TextEncoder().encode("time,value\n1,2\n");

const validCsvOfSize = (size: number) => {
  const header = "value,note\n";
  const firstRows = "1,a\n2,b\n";
  const remaining =
    size - new TextEncoder().encode(header + firstRows).byteLength;
  const rowBytes = 1000;
  let count = Math.floor(remaining / rowBytes);
  let lastRowBytes = remaining - count * rowBytes;
  if (lastRowBytes > 0 && lastRowBytes < 3) {
    count -= 1;
    lastRowBytes += rowBytes;
  }
  const longRow = `1,${"x".repeat(rowBytes - 3)}\n`;
  const lastRow =
    lastRowBytes === 0 ? "" : `1,${"x".repeat(lastRowBytes - 3)}\n`;
  const rows = lastRow + longRow.repeat(count);
  return new TextEncoder().encode(header + firstRows + rows);
};

const expectNonEmptyError = async (response: Response) => {
  const error = (await response.json()).error;
  expect(typeof error).toBe("string");
  expect(error.length).toBeGreaterThan(0);
  return error as string;
};

const multipart = (
  app: ReturnType<typeof import("./createApp.js").createApp>,
  cookie: string,
  attachments: { name: string; type: string; bytes: Uint8Array }[],
  situation = "添付付きの相談",
  organizationId?: string,
) => {
  const form = new FormData();
  form.set("situation", situation);
  if (organizationId !== undefined) form.set("organizationId", organizationId);
  for (const attachment of attachments)
    form.append(
      "attachment",
      new Blob([attachment.bytes], { type: attachment.type }),
      attachment.name,
    );
  return app.request(
    new Request("https://app.example/api/consultations", {
      method: "POST",
      headers: { cookie },
      body: form,
    }),
  );
};

const createAttachmentConsultation = async () => {
  const fixture = await createConsultationUser(
    `asker-${crypto.randomUUID()}@example.com`,
  );
  const response = await multipart(fixture.app, fixture.userCookie, [
    { name: "photo.png", type: "image/png", bytes: png() },
    { name: "measurements.csv", type: "text/csv", bytes: csv },
  ]);
  expect(response.status).toBe(201);
  const body = await response.json();
  return { ...fixture, body } as typeof fixture & {
    body: { id: string; attachments: { id: string; url: string }[] };
  };
};

describe("consultation attachment REST API", () => {
  let sharedAttachmentConsultation:
    | ReturnType<typeof createAttachmentConsultation>
    | undefined;
  const attachmentConsultationOnce = () =>
    (sharedAttachmentConsultation ??= createAttachmentConsultation());
  it("deletes the uploaded object when saving its attachment fails", async () => {
    const fixture = await createApiFixture();
    const adminCookie = await loginAs(
      fixture.app,
      "admin@example.com",
      "correct-password-123",
    );
    const userCookie = await createUserWithPermissions(
      fixture.app,
      adminCookie,
      {
        email: `cleanup-${crypto.randomUUID()}@example.com`,
        permissions,
        viewableOrganizationNames: [organization],
        organizationNames: [organization],
      },
    );
    const putFile = vi.spyOn(fixture.dependencies.fileStorage, "putFile");
    const deleteFile = vi.spyOn(fixture.dependencies.fileStorage, "deleteFile");
    vi.spyOn(
      fixture.dependencies.consultationAttachmentRepository,
      "save",
    ).mockRejectedValue(new Error("attachment save failed"));

    const response = await multipart(fixture.app, userCookie, [
      { name: "photo.png", type: "image/png", bytes: png() },
    ]);
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(putFile).toHaveBeenCalledOnce();
    expect(deleteFile).toHaveBeenCalledExactlyOnceWith(
      putFile.mock.calls[0][0],
    );
  });

  it("logs cleanup failure without changing the failed-save response status", async () => {
    const fixture = await createApiFixture();
    const adminCookie = await loginAs(
      fixture.app,
      "admin@example.com",
      "correct-password-123",
    );
    const userCookie = await createUserWithPermissions(
      fixture.app,
      adminCookie,
      {
        email: `cleanup-error-${crypto.randomUUID()}@example.com`,
        permissions,
        viewableOrganizationNames: [organization],
        organizationNames: [organization],
      },
    );
    vi.spyOn(
      fixture.dependencies.consultationAttachmentRepository,
      "save",
    ).mockRejectedValue(new Error("attachment save failed"));
    const attachments = [
      { name: "photo.png", type: "image/png", bytes: png() },
    ];
    const failedSave = await multipart(fixture.app, userCookie, attachments);
    expect(failedSave.status).toBeGreaterThanOrEqual(400);
    const cleanupError = new Error("delete failed");
    cleanupError.name = "CleanupError";
    vi.spyOn(fixture.dependencies.fileStorage, "deleteFile").mockRejectedValue(
      cleanupError,
    );
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    try {
      const response = await multipart(fixture.app, userCookie, attachments);
      expect(response.status).toBe(failedSave.status);
      expect(consoleError).toHaveBeenCalledWith(
        "Attachment cleanup failed:",
        cleanupError.name,
      );
    } finally {
      consoleError.mockRestore();
    }
  });

  it("matches all visible organizations for an empty multipart organization choice", async () => {
    let matchingCalls = 0;
    const fixture = await createApiFixture({
      consultationMatching: {
        rankJudgmentCases: async (input) => {
          matchingCalls += 1;
          return input.candidates.map((candidate) => ({
            id: candidate.id,
            similarity: "同じ判断軸",
          }));
        },
      },
    });
    const adminCookie = await loginAs(
      fixture.app,
      "admin@example.com",
      "correct-password-123",
    );
    const cookie = await createUserWithPermissions(fixture.app, adminCookie, {
      email: `all-organizations-${crypto.randomUUID()}@example.com`,
      permissions: ["consult"],
      viewableOrganizationNames: [organization, "sample-task-viewer-app"],
      organizationNames: [organization],
    });
    const situation = "URL を含む相談";
    const jsonResponse = await call(
      fixture.app,
      cookie,
      "POST",
      "/api/consultations",
      { situation },
    );
    const multipartResponse = await multipart(
      fixture.app,
      cookie,
      [{ name: "photo.png", type: "image/png", bytes: png() }],
      situation,
      "",
    );
    expect(jsonResponse.status).toBe(201);
    expect(multipartResponse.status).toBe(201);
    expect(matchingCalls).toBe(2);
    expect((await multipartResponse.json()).judgmentCases).toEqual(
      (await jsonResponse.json()).judgmentCases,
    );
  });

  it("keeps JSON consultation creation working without attachments", async () => {
    const { app, userCookie } = await createConsultationUser(
      `json-${crypto.randomUUID()}@example.com`,
    );
    const response = await call(app, userCookie, "POST", "/api/consultations", {
      situation: "添付なしの相談",
    });
    expect(response.status).toBe(201);
    expect((await response.json()).attachments ?? []).toEqual([]);
  });

  it("creates image and CSV attachments and returns their metadata", async () => {
    const bytes = png();
    const { body } = await (async () => {
      const fixture = await createConsultationUser(
        `metadata-${crypto.randomUUID()}@example.com`,
      );
      const response = await multipart(fixture.app, fixture.userCookie, [
        { name: "photo.png", type: "image/png", bytes },
        { name: "measurements.csv", type: "text/csv", bytes: csv },
      ]);
      expect(response.status).toBe(201);
      return { body: await response.json() };
    })();
    expect(body.attachments).toEqual([
      {
        id: expect.any(String),
        kind: "image",
        fileName: "photo.png",
        mediaType: "image/png",
        byteSize: bytes.byteLength,
        url: expect.stringMatching(/^\/api\/attachments\//),
      },
      {
        id: expect.any(String),
        kind: "csv",
        fileName: "measurements.csv",
        mediaType: "text/csv",
        byteSize: csv.byteLength,
        url: expect.stringMatching(/^\/api\/attachments\//),
      },
    ]);
  });

  it("passes decoded image bytes and CSV text to consultation matching", async () => {
    let matchingInput: { attachments?: unknown[] } | null = null;
    const fixture = await createApiFixture({
      consultationMatching: {
        rankJudgmentCases: async (input) => {
          matchingInput = input as { attachments?: unknown[] };
          return [];
        },
      },
    });
    const adminCookie = await loginAs(
      fixture.app,
      "admin@example.com",
      "correct-password-123",
    );
    const cookie = await createUserWithPermissions(fixture.app, adminCookie, {
      email: `matching-${crypto.randomUUID()}-capture@example.com`,
      permissions: ["consult"],
      viewableOrganizationNames: [organization],
      organizationNames: [organization],
    });
    await multipart(fixture.app, cookie, [
      { name: "photo.png", type: "image/png", bytes: png() },
      { name: "measurements.csv", type: "text/csv", bytes: csv },
    ]);
    expect(matchingInput?.attachments).toEqual([
      { kind: "image", mediaType: "image/png", data: expect.any(Uint8Array) },
      { kind: "csv", fileName: "measurements.csv", text: "time,value\n1,2\n" },
    ]);
    const firstAttachment = matchingInput?.attachments?.[0];
    expect(firstAttachment).toBeDefined();
    expect((firstAttachment as { data: Uint8Array }).data).toEqual(png());
  });

  it.each([
    {
      name: "image.gif",
      type: "image/gif",
      bytes: new Uint8Array([71, 73, 70, 56]),
    },
    {
      name: "notes.txt",
      type: "text/plain",
      bytes: new TextEncoder().encode("not an attachment"),
    },
  ])("rejects unsupported attachment $name", async (attachment) => {
    const { app, userCookie } = await createConsultationUser(
      `unsupported-${crypto.randomUUID()}@example.com`,
    );
    const valid = await multipart(app, userCookie, [
      { name: "valid.png", type: "image/png", bytes: png() },
    ]);
    expect(valid.status).toBe(201);
    const response = await multipart(app, userCookie, [attachment]);
    expect(response.status).toBe(400);
    await expectNonEmptyError(response);
  });

  it("rejects an image wider than 8000 pixels", async () => {
    const { app, userCookie } = await createConsultationUser(
      `wide-${crypto.randomUUID()}@example.com`,
    );
    const valid = await multipart(app, userCookie, [
      { name: "valid.png", type: "image/png", bytes: png(8000) },
    ]);
    expect(valid.status).toBe(201);
    const response = await multipart(app, userCookie, [
      { name: "wide.png", type: "image/png", bytes: png(8001) },
    ]);
    expect(response.status).toBe(400);
    expect(await expectNonEmptyError(response)).toContain("8000");
  });

  describe("image size limit", () => {
    let limit: {
      app: Awaited<ReturnType<typeof createConsultationUser>>["app"];
      userCookie: string;
      underFiveMiB: Uint8Array;
      overFiveMiB: Uint8Array;
    };

    beforeAll(async () => {
      const { app, userCookie } = await createConsultationUser(
        `large-${crypto.randomUUID()}@example.com`,
      );
      limit = {
        app,
        userCookie,
        underFiveMiB: png(1, new Uint8Array(5 * 1024 * 1024 - 24)),
        overFiveMiB: png(1, new Uint8Array(5 * 1024 * 1024 - 23)),
      };
    });

    it("accepts an image just under 5 MiB", async () => {
      const valid = await multipart(limit.app, limit.userCookie, [
        { name: "valid.png", type: "image/png", bytes: limit.underFiveMiB },
      ]);
      expect(valid.status).toBe(201);
    });

    it("rejects an image over 5 MiB", async () => {
      const response = await multipart(limit.app, limit.userCookie, [
        { name: "large.png", type: "image/png", bytes: limit.overFiveMiB },
      ]);
      expect(response.status).toBe(400);
      expect(await expectNonEmptyError(response)).toMatch(/5|MiB/);
    });
  });

  it.each([
    new Uint8Array(new TextEncoder().encode("a,b\n1\n")),
    new Uint8Array(new TextEncoder().encode("a,b\nx,y\n")),
    new Uint8Array([
      116, 105, 109, 101, 44, 118, 97, 108, 117, 101, 10, 49, 44, 255, 254, 10,
    ]),
    new Uint8Array(new TextEncoder().encode("a,b\n")),
  ])("rejects invalid CSV content", async (bytes) => {
    const { app, userCookie } = await createConsultationUser(
      `csv-${crypto.randomUUID()}@example.com`,
    );
    const valid = await multipart(app, userCookie, [
      { name: "valid.csv", type: "text/csv", bytes: csv },
    ]);
    expect(valid.status).toBe(201);
    const response = await multipart(app, userCookie, [
      { name: "bad.csv", type: "text/csv", bytes },
    ]);
    expect(response.status).toBe(400);
    await expectNonEmptyError(response);
  });

  it("rejects a CSV over 1 MiB and accepts exactly 1 MiB", async () => {
    const { app, userCookie } = await createConsultationUser(
      `csv-size-${crypto.randomUUID()}@example.com`,
    );
    const valid = await multipart(app, userCookie, [
      {
        name: "exact.csv",
        type: "text/csv",
        bytes: validCsvOfSize(1024 * 1024),
      },
    ]);
    expect(valid.status).toBe(201);
    const response = await multipart(app, userCookie, [
      {
        name: "over.csv",
        type: "text/csv",
        bytes: validCsvOfSize(1024 * 1024 + 1),
      },
    ]);
    expect(response.status).toBe(400);
    expect(await expectNonEmptyError(response)).toMatch(/1|MiB/);
  });

  it("rejects more than five files in one request", async () => {
    const fixture = await createConsultationUser(
      `limits-${crypto.randomUUID()}@example.com`,
    );
    const five = await multipart(
      fixture.app,
      fixture.userCookie,
      Array.from({ length: 5 }, (_, index) => ({
        name: `file-${index}.png`,
        type: "image/png",
        bytes: png(),
      })),
    );
    expect(five.status).toBe(201);
    const six = await multipart(
      fixture.app,
      fixture.userCookie,
      Array.from({ length: 6 }, (_, index) => ({
        name: `file-${index}.png`,
        type: "image/png",
        bytes: png(),
      })),
    );
    expect(six.status).toBe(400);
  });

  describe("four images of 4.5 MiB each in one request", () => {
    let four: Response;

    beforeAll(async () => {
      const fixture = await createConsultationUser(
        `limits-four-${crypto.randomUUID()}@example.com`,
      );
      const largePng = png(1, new Uint8Array(4.5 * 1024 * 1024 - 24));
      four = await multipart(
        fixture.app,
        fixture.userCookie,
        Array.from({ length: 4 }, (_, index) => ({
          name: `large-${index}.png`,
          type: "image/png",
          bytes: largePng,
        })),
      );
    });

    it("accepts four images of 4.5 MiB each in one request", () => {
      expect(four.status).toBe(201);
    });
  });

  describe("more than 20 MiB in total", () => {
    let total: Response;

    beforeAll(async () => {
      const fixture = await createConsultationUser(
        `limits-${crypto.randomUUID()}@example.com`,
      );
      const largePng = png(1, new Uint8Array(4.5 * 1024 * 1024 - 24));
      total = await multipart(
        fixture.app,
        fixture.userCookie,
        Array.from({ length: 5 }, (_, index) => ({
          name: `large-${index}.png`,
          type: "image/png",
          bytes: largePng,
        })),
      );
    });

    it("rejects more than 20 MiB in total", async () => {
      expect(total.status).toBe(400);
      expect(await expectNonEmptyError(total)).toMatch(/20|MiB/);
    });
  });

  it("opens an attachment for the asker with private no-store caching", async () => {
    const { app, userCookie, body } = await attachmentConsultationOnce();
    const response = await call(
      app,
      userCookie,
      "GET",
      body.attachments[0].url,
    );
    expect(response.status).toBe(200);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(png());
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const csvResponse = await call(
      app,
      userCookie,
      "GET",
      body.attachments[1].url,
    );
    expect(csvResponse.status).toBe(200);
    expect(new Uint8Array(await csvResponse.arrayBuffer())).toEqual(csv);
    expect(csvResponse.headers.get("content-type")).toBe("text/csv");
  });

  it("requires a session to open an attachment", async () => {
    const { app, body } = await createAttachmentConsultation();
    const response = await app.request(
      `https://app.example${body.attachments[0].url}`,
    );
    expect(response.status).toBe(401);
  });

  it("hides an attachment from another organization and another tenant", async () => {
    const { app, body, adminCookie } = await createAttachmentConsultation();
    const other = await createUserWithPermissions(app, adminCookie, {
      email: `outside-${crypto.randomUUID()}@example.com`,
      permissions: ["consult"],
      viewableOrganizationNames: ["sample-task-viewer-app"],
      organizationNames: ["sample-task-viewer-app"],
    });
    expect(
      (await call(app, other, "GET", body.attachments[0].url)).status,
    ).toBe(404);
    const sameOrganizationWithoutConsult = await createUserWithPermissions(
      app,
      adminCookie,
      {
        email: `same-organization-${crypto.randomUUID()}@example.com`,
        permissions: [],
        viewableOrganizationNames: [organization],
        organizationNames: [organization],
      },
    );
    const sameOrganizationResponse = await call(
      app,
      sameOrganizationWithoutConsult,
      "GET",
      body.attachments[0].url,
    );
    expect(sameOrganizationResponse.status).toBe(404);
    await expectNonEmptyError(sameOrganizationResponse);
    const tenantOwnerEmail = `tenant-${crypto.randomUUID()}@example.com`;
    await call(app, adminCookie, "POST", "/api/tenants", {
      name: `tenant-${crypto.randomUUID()}`,
      ownerEmail: tenantOwnerEmail,
      ownerName: "別テナント",
      ownerPassword: "tenant-password-123",
    });
    const tenantCookie = await loginAs(
      app,
      tenantOwnerEmail,
      "tenant-password-123",
    );
    expect(
      (await call(app, tenantCookie, "GET", body.attachments[0].url)).status,
    ).toBe(404);
  });

  it("deletes an attachment as the asker and rejects another user", async () => {
    const { app, body, userCookie, adminCookie } =
      await createAttachmentConsultation();
    const other = await createUserWithPermissions(app, adminCookie, {
      email: `deleter-${crypto.randomUUID()}@example.com`,
      permissions: ["consult"],
      viewableOrganizationNames: [organization],
      organizationNames: [organization],
    });
    const rejectedDelete = await call(
      app,
      other,
      "DELETE",
      body.attachments[0].url,
    );
    expect(rejectedDelete.status).not.toBe(204);
    await expectNonEmptyError(rejectedDelete);
    expect(
      (await call(app, userCookie, "GET", body.attachments[0].url)).status,
    ).toBe(200);
    expect(
      (await call(app, userCookie, "DELETE", body.attachments[0].url)).status,
    ).toBe(204);
    expect(
      (await call(app, userCookie, "GET", body.attachments[0].url)).status,
    ).toBe(404);
  });

  it("links attachments to a recorded judgment and enforces case visibility", async () => {
    const { app, body, userCookie, adminCookie } =
      await createAttachmentConsultation();
    const organizations = await call(
      app,
      userCookie,
      "GET",
      "/api/organizations",
    );
    const organizationId = (await organizations.json()).items.find(
      (item: { name: string }) => item.name === organization,
    ).id;
    const recorded = await call(
      app,
      userCookie,
      "PUT",
      `/api/consultations/${body.id}/judgment`,
      {
        decision: "判断",
        reason: "理由",
        organizationId,
        criterionIds: [],
        newCriterionNames: ["添付軸"],
      },
    );
    const judgmentCaseId = (await recorded.json()).recordedJudgment
      .judgmentCaseId;
    const detail = await call(
      app,
      userCookie,
      "GET",
      `/api/judgment-cases/${judgmentCaseId}`,
    );
    expect((await detail.json()).attachments).toHaveLength(2);
    const viewer = await createUserWithPermissions(app, adminCookie, {
      email: `viewer-${crypto.randomUUID()}@example.com`,
      permissions: ["viewJudgmentCases"],
      viewableOrganizationNames: [organization],
      organizationNames: [organization],
    });
    expect(
      (await call(app, viewer, "GET", body.attachments[0].url)).status,
    ).toBe(200);
    const outside = await createUserWithPermissions(app, adminCookie, {
      email: `outside-case-${crypto.randomUUID()}@example.com`,
      permissions: ["viewJudgmentCases"],
      viewableOrganizationNames: ["sample-task-viewer-app"],
      organizationNames: ["sample-task-viewer-app"],
    });
    const outsideResponse = await call(
      app,
      outside,
      "GET",
      body.attachments[0].url,
    );
    expect(outsideResponse.status).toBe(404);
    await expectNonEmptyError(outsideResponse);
  });
});
