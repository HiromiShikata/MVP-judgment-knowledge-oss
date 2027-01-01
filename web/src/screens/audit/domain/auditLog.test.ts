import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  type AuditLogEntryView,
  auditActionLabels,
  auditLoadStatus,
  auditLogRowModel,
  auditTargetTypeLabels,
  systemActorLabel,
} from "./auditLog.js";

const serverUsecaseDirectory = fileURLToPath(
  new URL("../../../../../src/domain/usecase", import.meta.url),
);

const sourceFiles = (directory: string): string[] =>
  readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return name.endsWith(".ts") && !name.endsWith(".test.ts") ? [path] : [];
  });

const literalsAfterKey = (source: string, key: string): string[] => {
  const expressions = [
    ...source.matchAll(new RegExp(`\\b${key}:\\s*([^,;]*)`, "gu")),
  ];
  return expressions.flatMap(([, expression]) =>
    [...expression.matchAll(/(===\s*|[:?|]\s*)?"([a-zA-Z]+)"/gu)]
      .filter(([, operator]) => operator?.trim() !== "===")
      .map(([, , literal]) => literal ?? ""),
  );
};

const helperArgumentLiterals = (source: string): string[] =>
  /recordFactorChange\(/u.test(source)
    ? [...source.matchAll(/^\s*"([a-zA-Z]+)",\s*$/gmu)].map(
        ([, literal]) => literal ?? "",
      )
    : [];

const extractNames = (key: string, extra: boolean): string[] => {
  const names = sourceFiles(serverUsecaseDirectory).flatMap((path) => {
    const source = readFileSync(path, "utf8");
    return [
      ...literalsAfterKey(source, key),
      ...(extra ? helperArgumentLiterals(source) : []),
    ];
  });
  return [...new Set(names)].sort();
};

const serverActionNames = (): string[] => extractNames("action", true);

const serverTargetTypeNames = (): string[] => extractNames("targetType", false);

const entry = (
  overrides: Partial<AuditLogEntryView> = {},
): AuditLogEntryView => ({
  id: "entry-1",
  tenantId: "tenant-a",
  actorUserId: "user-1",
  actorEmail: "owner@example.com",
  action: "userCreated",
  targetType: "user",
  targetId: "user-2",
  targetName: null,
  occurredAt: "2026-06-01T00:00:00.000Z",
  ipAddress: "203.0.113.7",
  ...overrides,
});

describe("auditLogRowModel", () => {
  it.each([
    {
      name: "a user action shows the actor email and the labelled action and target",
      input: entry(),
      expected: {
        actorLabel: "owner@example.com",
        actionLabel: "利用者の発行",
        targetLabel: "利用者",
        targetId: "user-2",
        targetName: null,
      },
    },
    {
      name: "a contract change by the payment notice has no actor and shows the system",
      input: entry({
        actorUserId: null,
        actorEmail: null,
        action: "contractStateChanged",
        targetType: "tenantSubscription",
        ipAddress: null,
      }),
      expected: {
        actorLabel: systemActorLabel,
        actionLabel: "契約の状態の変更",
        targetLabel: "契約",
        targetId: "user-2",
        targetName: null,
      },
    },
    {
      name: "a failed login is shown with the e-mail address that was tried",
      input: entry({
        actorUserId: null,
        action: "loginFailed",
        targetType: "user",
      }),
      expected: {
        actorLabel: "owner@example.com",
        actionLabel: "ログイン失敗",
        targetLabel: "利用者",
        targetId: "user-2",
        targetName: null,
      },
    },
    {
      name: "a target with a name shows the name and not the id",
      input: entry({
        targetType: "organization",
        targetName: "テスト組織",
      }),
      expected: {
        actorLabel: "owner@example.com",
        actionLabel: "利用者の発行",
        targetLabel: "組織",
        targetName: "テスト組織",
        targetId: null,
      },
    },
    {
      name: "a target without a name keeps its id and has no name",
      input: entry({
        targetType: "role",
        targetName: null,
      }),
      expected: {
        targetLabel: "ロール",
        targetName: null,
        targetId: "user-2",
      },
    },
  ])("$name", ({ input, expected }) => {
    const row = auditLogRowModel(input);
    expect(row).toMatchObject({
      id: input.id,
      occurredAt: input.occurredAt,
      ipAddress: input.ipAddress,
      ...expected,
    });
  });
});

describe("audit labels cover every name the server writes", () => {
  it("finds the action names the server writes in its use cases", () => {
    expect(serverActionNames().length).toBeGreaterThan(20);
  });

  it("has a Japanese label for every action name the server writes", () => {
    const labelled = Object.keys(auditActionLabels).sort();
    expect(
      serverActionNames().filter((name) => !labelled.includes(name)),
    ).toEqual([]);
    expect(
      labelled.filter((name) => !serverActionNames().includes(name)),
    ).toEqual([]);
  });

  it("has a Japanese label for every target type the server writes", () => {
    const labelled = Object.keys(auditTargetTypeLabels).sort();
    expect(serverTargetTypeNames()).toEqual(labelled);
  });
});

describe("auditLoadStatus", () => {
  it.each([
    {
      name: "a 403 answer is shown as no permission",
      status: 403,
      expected: "forbidden",
    },
    {
      name: "a 402 answer is shown as the payment notice",
      status: 402,
      expected: "paymentRequired",
    },
    {
      name: "a 500 answer is shown as a load error",
      status: 500,
      expected: "error",
    },
  ])("$name", ({ status, expected }) => {
    expect(auditLoadStatus(status)).toBe(expected);
  });
});
