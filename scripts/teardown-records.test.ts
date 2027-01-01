import { describe, expect, it, vi } from "vitest";
import type { SeedJudgmentCaseFile } from "../src/domain/seed/SeedJudgmentCaseFile";
import { seedRecordIds } from "../src/domain/seed/seedRecordIds";
import {
  buildAttachmentKeysQuery,
  buildDocumentIdsQuery,
} from "./provisioning/buildTeardownSql";
import {
  assertRemoteExecuteConfirmed,
  buildR2DeleteArgs,
  parseD1Results,
  parseKeyRows,
  parseTeardownArgs,
  runRecordTeardown,
} from "./teardown-records";

const seed: SeedJudgmentCaseFile[] = [
  {
    organization: "Example Organization",
    sourceTitle: "Example source",
    sourceUrl: "https://example.com/source",
    date: "2026-01-01",
    situation: "Example situation",
    decision: "Example decision",
    reason: "Example reason",
    criteria: ["Example criterion"],
    quote: "Example quote",
  },
];

const d1Results = (results: Record<string, unknown>[]): string =>
  JSON.stringify([{ results, success: true, meta: {} }]);

describe("teardown-records attachment cleanup", () => {
  it("uses the tenant-scoped key query before deleting R2 objects", () => {
    const query = buildAttachmentKeysQuery("sample");

    expect(query).toMatch(/^SELECT\s+storage_key/i);
    expect(query).toMatch(/consultation_attachment/i);
    expect(query).toMatch(/tenant_id\s*=\s*'sample'/i);
    expect(query).not.toMatch(/DELETE\s+/i);
  });

  it("rejects a missing tenant id before running Wrangler", () => {
    expect(() => parseTeardownArgs(["--target", "local"])).toThrow(
      "--tenant-id is required",
    );
  });

  it("rejects a missing organization name before running Wrangler", () => {
    expect(() =>
      parseTeardownArgs(["--target", "local", "--tenant-id", "tenant-123"]),
    ).toThrow("--organization-name is required");
  });

  it("returns the supplied tenant id", () => {
    expect(
      parseTeardownArgs([
        "--target",
        "local",
        "--tenant-id",
        "tenant-123",
        "--organization-name",
        "Organization",
      ]),
    ).toMatchObject({ tenantId: "tenant-123" });
  });

  it.each([
    {
      name: "multiple statement results",
      stdout:
        '[{"results":[],"success":true,"meta":{"duration":0}},{"results":[{"storage_key":"k1"},{"storage_key":"k2"}],"success":true,"meta":{"duration":0}}]',
      expected: [{ storage_key: "k1" }, { storage_key: "k2" }],
    },
    {
      name: "single empty result",
      stdout: '[{"results":[],"success":true,"meta":{"duration":0}}]',
      expected: [],
    },
  ])("parses $name from Wrangler output", ({ stdout, expected }) => {
    expect(parseD1Results(stdout)).toEqual(expected);
  });

  it("parses rows from a realistic multi-statement Wrangler result", () => {
    expect(
      parseD1Results(
        '[{"results":[{"id":"document-recorded"}],"success":true,"meta":{}},{"results":[{"id":"another"}],"success":true,"meta":{}}]',
      ),
    ).toEqual([{ id: "document-recorded" }, { id: "another" }]);
  });

  it("throws for invalid JSON", () => {
    expect(() => parseD1Results("not JSON")).toThrow();
  });

  it.each([
    {
      name: "stdout that is not an array",
      stdout: '{"results":[]}',
      message: /array/,
    },
    {
      name: "an entry that is not an object",
      stdout: '["not an object"]',
      message: /object|results/,
    },
    {
      name: "an entry whose success is false",
      stdout: '[{"success":false,"results":[]}]',
      message: /success/,
    },
    {
      name: "an entry whose results field is missing",
      stdout: '[{"success":true}]',
      message: /results/,
    },
    {
      name: "an entry whose results field is not an array",
      stdout: '[{"success":true,"results":{}}]',
      message: /results/,
    },
  ])("rejects $name", ({ stdout, message }) => {
    expect(() => parseD1Results(stdout)).toThrow(message);
  });

  it("keeps rows from a realistic successful Wrangler array", () => {
    expect(
      parseD1Results(
        '[{"results":[{"storage_key":"k1"}],"success":true,"meta":{}}]',
      ),
    ).toEqual([{ storage_key: "k1" }]);
  });

  it.each([
    {
      name: "two rows in order",
      stdout: d1Results([{ id: "first" }, { id: "second" }]),
      expected: ["first", "second"],
    },
    {
      name: "a row with an empty value",
      stdout: d1Results([{ storage_key: "" }]),
      column: "storage_key",
      message: /storage_key/,
    },
    {
      name: "a row with a non-string value",
      stdout: d1Results([{ storage_key: 123 }]),
      column: "storage_key",
      message: /storage_key/,
    },
  ])(
    "validates key rows for $name",
    ({ stdout, expected, column, message }) => {
      if (expected) {
        expect(parseKeyRows(stdout, "id")).toEqual(expected);
        return;
      }
      expect(() => parseKeyRows(stdout, column ?? "storage_key")).toThrow(
        message,
      );
    },
  );

  it("rejects a row that lacks the requested column", () => {
    expect(() =>
      parseKeyRows(d1Results([{ other: "value" }]), "storage_key"),
    ).toThrow(/storage_key/);
  });

  it("deletes attachment keys then document ids before deleting D1 records", async () => {
    const runD1Query = vi
      .fn<(sql: string) => Promise<string>>()
      .mockResolvedValueOnce(
        d1Results([
          { storage_key: "attachment-1" },
          { storage_key: "attachment-2" },
        ]),
      )
      .mockResolvedValueOnce(
        d1Results([{ id: "document-1" }, { id: "document-2" }]),
      );
    const deleteR2Object = vi
      .fn<(key: string) => Promise<void>>()
      .mockResolvedValue(undefined);
    const runD1Sql = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);

    await runRecordTeardown(
      { runD1Query, deleteR2Object, runD1Sql },
      { tenantId: "tenant-123", seed },
    );

    expect(runD1Query).toHaveBeenNthCalledWith(
      1,
      buildAttachmentKeysQuery("tenant-123"),
    );
    expect(runD1Query).toHaveBeenNthCalledWith(
      2,
      buildDocumentIdsQuery("tenant-123", seedRecordIds("tenant-123", seed)),
    );
    expect(deleteR2Object).toHaveBeenCalledTimes(4);
    expect(deleteR2Object.mock.calls.map(([key]) => key)).toEqual([
      "attachment-1",
      "attachment-2",
      "document-1",
      "document-2",
    ]);
    expect(runD1Sql).toHaveBeenCalledTimes(1);
  });

  it("does not delete anything when the attachment query is malformed", async () => {
    const runD1Query = vi
      .fn<(sql: string) => Promise<string>>()
      .mockResolvedValue("not JSON");
    const deleteR2Object = vi
      .fn<(key: string) => Promise<void>>()
      .mockResolvedValue(undefined);
    const runD1Sql = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);

    await expect(
      runRecordTeardown(
        { runD1Query, deleteR2Object, runD1Sql },
        { tenantId: "tenant-123", seed },
      ),
    ).rejects.toThrow();
    expect(deleteR2Object).not.toHaveBeenCalled();
    expect(runD1Sql).not.toHaveBeenCalled();
  });

  it("stops R2 deletion at the rejected key and does not run D1 SQL", async () => {
    const runD1Query = vi
      .fn<(sql: string) => Promise<string>>()
      .mockResolvedValueOnce(
        d1Results([
          { storage_key: "attachment-1" },
          { storage_key: "attachment-2" },
          { storage_key: "attachment-3" },
        ]),
      )
      .mockResolvedValueOnce(d1Results([]));
    const deleteR2Object = vi
      .fn<(key: string) => Promise<void>>()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("delete failed"));
    const runD1Sql = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);

    await expect(
      runRecordTeardown(
        { runD1Query, deleteR2Object, runD1Sql },
        { tenantId: "tenant-123", seed },
      ),
    ).rejects.toThrow("delete failed");
    expect(deleteR2Object.mock.calls.map(([key]) => key)).toEqual([
      "attachment-1",
      "attachment-2",
    ]);
    expect(runD1Sql).not.toHaveBeenCalled();
  });

  it("does not delete when the document query has a row without id", async () => {
    const runD1Query = vi
      .fn<(sql: string) => Promise<string>>()
      .mockResolvedValueOnce(d1Results([{ storage_key: "attachment-1" }]))
      .mockResolvedValueOnce(d1Results([{ other: "missing-id" }]));
    const deleteR2Object = vi
      .fn<(key: string) => Promise<void>>()
      .mockResolvedValue(undefined);
    const runD1Sql = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);

    await expect(
      runRecordTeardown(
        { runD1Query, deleteR2Object, runD1Sql },
        { tenantId: "tenant-123", seed },
      ),
    ).rejects.toThrow(/id/);
    expect(deleteR2Object).not.toHaveBeenCalled();
    expect(runD1Sql).not.toHaveBeenCalled();
  });

  it("runs D1 SQL once when both queries return empty results", async () => {
    const runD1Query = vi
      .fn<(sql: string) => Promise<string>>()
      .mockResolvedValue(d1Results([]));
    const deleteR2Object = vi
      .fn<(key: string) => Promise<void>>()
      .mockResolvedValue(undefined);
    const runD1Sql = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);

    await runRecordTeardown(
      { runD1Query, deleteR2Object, runD1Sql },
      { tenantId: "tenant-123", seed },
    );

    expect(deleteR2Object).not.toHaveBeenCalled();
    expect(runD1Sql).toHaveBeenCalledTimes(1);
  });

  it.each([
    {
      name: "local without persist-to",
      input: {
        bucket: "bucket",
        key: "path/file.csv",
        target: "local" as const,
        config: "wrangler.toml",
      },
      expected: [
        "r2",
        "object",
        "delete",
        "bucket/path/file.csv",
        "--local",
        "--config",
        "wrangler.toml",
      ],
    },
    {
      name: "remote with persist-to",
      input: {
        bucket: "bucket",
        key: "path/file.csv",
        target: "remote" as const,
        config: "wrangler.toml",
        persistTo: "/tmp/wrangler-state",
      },
      expected: [
        "r2",
        "object",
        "delete",
        "bucket/path/file.csv",
        "--remote",
        "--config",
        "wrangler.toml",
        "--persist-to",
        "/tmp/wrangler-state",
      ],
    },
  ])("builds exact R2 delete args for $name", ({ input, expected }) => {
    expect(buildR2DeleteArgs(input)).toEqual(expected);
  });

  it("includes persist-to for a document object key", () => {
    expect(
      buildR2DeleteArgs({
        bucket: "bucket",
        key: "document-recorded",
        target: "local",
        config: "wrangler.toml",
        persistTo: "/tmp/wrangler-state",
      }),
    ).toContain("--persist-to");
  });
});

describe("teardown execution mode", () => {
  it.each([
    { name: "default", flags: [], execute: false },
    { name: "execute", flags: ["--execute"], execute: true },
    { name: "legacy dry-run", flags: ["--dry-run"], execute: false },
  ])("uses the $name execution mode", ({ flags, execute }) => {
    expect(
      parseTeardownArgs([
        "--tenant-id",
        "sample",
        "--organization-name",
        "Example Organization",
        ...flags,
      ]).execute,
    ).toBe(execute);
  });
});

describe("remote execute confirmation", () => {
  const remote = {
    target: "remote",
    database: "example-db-remote",
    tenantId: "sample",
  };

  it("rejects a remote execute without --confirm-database", () => {
    expect(() =>
      assertRemoteExecuteConfirmed({
        ...remote,
        execute: true,
        options: new Map([["--confirm-tenant-id", "sample"]]),
      }),
    ).toThrow("--confirm-database must equal --database");
  });

  it("rejects a remote execute whose tenant confirmation differs", () => {
    expect(() =>
      assertRemoteExecuteConfirmed({
        ...remote,
        execute: true,
        options: new Map([
          ["--confirm-database", "example-db-remote"],
          ["--confirm-tenant-id", "other"],
        ]),
      }),
    ).toThrow("--confirm-tenant-id must equal --tenant-id");
  });

  it("accepts a remote execute when both confirmations match", () => {
    expect(() =>
      assertRemoteExecuteConfirmed({
        ...remote,
        execute: true,
        options: new Map([
          ["--confirm-database", "example-db-remote"],
          ["--confirm-tenant-id", "sample"],
        ]),
      }),
    ).not.toThrow();
  });

  it("needs no confirmation for a remote dry run or a local execute", () => {
    expect(() =>
      assertRemoteExecuteConfirmed({
        ...remote,
        execute: false,
        options: new Map(),
      }),
    ).not.toThrow();
    expect(() =>
      assertRemoteExecuteConfirmed({
        ...remote,
        target: "local",
        execute: true,
        options: new Map(),
      }),
    ).not.toThrow();
  });
});
