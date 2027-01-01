import { describe, expect, it } from "vitest";
import type { AuditLogEntry } from "../../domain/entity/AuditLogEntry.js";
import { InMemoryAuditLogEntryRepository } from "./InMemoryAuditLogEntryRepository.js";

const SAME_TIME = new Date("2026-03-01T00:00:00.000Z");
const LATER_TIME = new Date("2026-03-01T00:00:01.000Z");

const entry = (id: string, occurredAt: Date): AuditLogEntry => ({
  id,
  tenantId: "tenant-a",
  actorUserId: null,
  actorEmail: null,
  action: "roleCreated",
  targetType: "role",
  targetId: null,
  occurredAt,
  ipAddress: null,
});

const entries = [
  entry("entry-a", SAME_TIME),
  entry("entry-b", SAME_TIME),
  entry("entry-c", SAME_TIME),
  entry("entry-d", LATER_TIME),
];

const pageAll = async (limit: number) => {
  const repository = new InMemoryAuditLogEntryRepository([...entries]);
  const paged: string[] = [];
  let before: Date | null = null;
  let beforeEntryId: string | null = null;
  for (let guard = 0; guard < 10; guard += 1) {
    const items: AuditLogEntry[] = await repository.listAuditLogEntries({
      tenantId: "tenant-a",
      before,
      beforeEntryId,
      limit,
    });
    if (items.length === 0) break;
    paged.push(...items.map((item) => item.id));
    const last = items[items.length - 1];
    before = last.occurredAt;
    beforeEntryId = last.id;
  }
  return paged;
};

describe("InMemoryAuditLogEntryRepository paging", () => {
  it.each([
    {
      name: "one entry per page",
      limit: 1,
      expected: ["entry-d", "entry-c", "entry-b", "entry-a"],
    },
    {
      name: "two entries per page",
      limit: 2,
      expected: ["entry-d", "entry-c", "entry-b", "entry-a"],
    },
    {
      name: "all entries in one page",
      limit: 10,
      expected: ["entry-d", "entry-c", "entry-b", "entry-a"],
    },
  ])(
    "returns every entry once with $name, ties broken by id descending",
    async ({ limit, expected }) => {
      expect(await pageAll(limit)).toEqual(expected);
    },
  );

  it.each([
    {
      name: "a time without an id keeps the strict time boundary",
      before: LATER_TIME,
      beforeEntryId: null,
      expected: ["entry-c", "entry-b", "entry-a"],
    },
    {
      name: "a time with an id returns the equal-time entries ordered before it",
      before: SAME_TIME,
      beforeEntryId: "entry-c",
      expected: ["entry-b", "entry-a"],
    },
  ])("$name", async ({ before, beforeEntryId, expected }) => {
    const repository = new InMemoryAuditLogEntryRepository([...entries]);
    const items = await repository.listAuditLogEntries({
      tenantId: "tenant-a",
      before,
      beforeEntryId,
      limit: 10,
    });
    expect(items.map((item) => item.id)).toEqual(expected);
  });
});
