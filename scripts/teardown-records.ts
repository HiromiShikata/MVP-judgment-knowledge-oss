import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { SeedJudgmentCaseFile } from "../src/domain/seed/SeedJudgmentCaseFile.js";
import { seedRecordIds } from "../src/domain/seed/seedRecordIds.js";
import {
  buildAccessTeardownSql,
  buildAttachmentKeysQuery,
  buildDocumentIdsQuery,
  buildRecordTeardownSql,
  buildTeardownCountQueries,
} from "./provisioning/buildTeardownSql.js";

const executeFile = promisify(execFile);
type Target = "local" | "remote";
type R2DeleteArgsInput = {
  bucket: string;
  key: string;
  target: Target;
  config: string;
  persistTo?: string;
};

export const buildR2DeleteArgs = ({
  bucket,
  key,
  target,
  config,
  persistTo,
}: R2DeleteArgsInput): string[] => [
  "r2",
  "object",
  "delete",
  `${bucket}/${key}`,
  `--${target}`,
  "--config",
  config,
  ...(persistTo ? ["--persist-to", persistTo] : []),
];

export const parseD1Results = (stdout: string): Record<string, unknown>[] => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch (error) {
    throw new Error("Wrangler D1 output could not be read as JSON", {
      cause: error,
    });
  }
  if (!Array.isArray(parsed))
    throw new Error("Wrangler D1 results must be an array");
  return parsed.flatMap((entry, index) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry))
      throw new Error(
        `Wrangler D1 result entry ${index} could not be read as an object`,
      );
    if ((entry as { success?: unknown }).success !== true)
      throw new Error(
        `Wrangler D1 result entry ${index} did not report success`,
      );
    const results = (entry as { results?: unknown }).results;
    if (!Array.isArray(results))
      throw new Error(
        `Wrangler D1 result entry ${index} results could not be read as an array`,
      );
    return results as Record<string, unknown>[];
  });
};

export const parseKeyRows = (stdout: string, column: string): string[] =>
  parseD1Results(stdout).map((row, index) => {
    const value =
      row && typeof row === "object" && !Array.isArray(row)
        ? row[column]
        : undefined;
    if (typeof value !== "string" || value.length === 0)
      throw new Error(
        `Wrangler D1 row ${index} ${column} could not be read as a non-empty string`,
      );
    return value;
  });

export type RecordTeardownIo = {
  runD1Query(sql: string): Promise<string>;
  deleteR2Object(key: string): Promise<void>;
  runD1Sql(): Promise<void>;
};

export const runRecordTeardown = async (
  io: RecordTeardownIo,
  input: {
    tenantId: string;
    seed: SeedJudgmentCaseFile[];
    organizationName?: string;
  },
): Promise<void> => {
  const attachmentKeys = parseKeyRows(
    await io.runD1Query(buildAttachmentKeysQuery(input.tenantId)),
    "storage_key",
  );
  const documentIds = parseKeyRows(
    await io.runD1Query(
      buildDocumentIdsQuery(
        input.tenantId,
        seedRecordIds(input.tenantId, input.seed, input.organizationName),
      ),
    ),
    "id",
  );
  for (const key of [...attachmentKeys, ...documentIds])
    await io.deleteR2Object(key);
  await io.runD1Sql();
};

const optionsFrom = (argv: string[]) => {
  const options = new Map<string, string>();
  for (let index = 0; index < argv.length; index += 1)
    if (
      argv[index]?.startsWith("--") &&
      argv[index] !== "--execute" &&
      argv[index] !== "--dry-run"
    )
      options.set(argv[index] as string, argv[++index] ?? "");
  return { options, execute: argv.includes("--execute") };
};
const required = (options: Map<string, string>, name: string) => {
  const value = options.get(name);
  if (!value) throw new Error(`${name} is required`);
  return value;
};

export const parseTeardownArgs = (argv: string[]) => {
  const { options, execute } = optionsFrom(argv);
  const tenantId = required(options, "--tenant-id");
  const organizationName = required(options, "--organization-name");
  return { options, execute, tenantId, organizationName };
};

export const assertRemoteExecuteConfirmed = ({
  target,
  execute,
  database,
  tenantId,
  options,
}: {
  target: string;
  execute: boolean;
  database: string;
  tenantId: string;
  options: Map<string, string>;
}) => {
  if (target !== "remote" || !execute) return;
  if (options.get("--confirm-database") !== database)
    throw new Error(
      "--confirm-database must equal --database to execute on remote",
    );
  if (options.get("--confirm-tenant-id") !== tenantId)
    throw new Error(
      "--confirm-tenant-id must equal --tenant-id to execute on remote",
    );
};
const main = async () => {
  const { options, execute, tenantId, organizationName } = parseTeardownArgs(
    process.argv.slice(2),
  );
  const target = required(options, "--target") as Target;
  if (target !== "local" && target !== "remote")
    throw new Error("target must be local or remote");
  const config = required(options, "--config");
  const database = required(options, "--database");
  const bucket = required(options, "--bucket");
  const persistTo = options.get("--persist-to");
  if (target === "remote" && persistTo)
    throw new Error("--persist-to is local only");
  assertRemoteExecuteConfirmed({
    target,
    execute,
    database,
    tenantId,
    options,
  });
  const seed = JSON.parse(
    await readFile(path.resolve("data/seed/judgment-cases.json"), "utf8"),
  ) as SeedJudgmentCaseFile[];
  const seedIds = seedRecordIds(tenantId, seed, organizationName);
  const targetFlag = `--${target}`;
  const queryArgs = [
    "d1",
    "execute",
    database,
    targetFlag,
    "--config",
    config,
    ...(persistTo ? ["--persist-to", persistTo] : []),
    "--json",
    "--command",
    buildAttachmentKeysQuery(tenantId),
  ];
  const sqlArgsBase = [
    "d1",
    "execute",
    database,
    targetFlag,
    "--config",
    config,
    ...(persistTo ? ["--persist-to", persistTo] : []),
  ];
  const recordSql = buildRecordTeardownSql(tenantId, seedIds);
  const accessSql = buildAccessTeardownSql(tenantId, seedIds.organizationIds);
  if (!execute) {
    const runQuery = async (sql: string) =>
      (await executeFile("wrangler", [...queryArgs.slice(0, -1), sql])).stdout;
    const attachmentKeys = parseKeyRows(
      await runQuery(buildAttachmentKeysQuery(tenantId)),
      "storage_key",
    );
    const documentIds = parseKeyRows(
      await runQuery(buildDocumentIdsQuery(tenantId, seedIds)),
      "id",
    );
    const counts: { table: string; count: number }[] = [];
    for (const { table, query } of buildTeardownCountQueries(
      `${recordSql}\n${accessSql}`,
    )) {
      const rows = parseD1Results(await runQuery(query));
      const count = rows[0]?.count;
      if (rows.length !== 1 || typeof count !== "number")
        throw new Error("Invalid teardown count");
      counts.push({ table, count });
    }
    console.log(
      JSON.stringify({ counts, attachmentKeys, documentIds }, null, 2),
    );
    return;
  }
  const directory = await mkdtemp(path.join(os.tmpdir(), "mvp-teardown-"));
  const file = path.join(directory, "teardown.sql");
  try {
    await runRecordTeardown(
      {
        runD1Query: async (sql) =>
          (await executeFile("wrangler", [...queryArgs.slice(0, -1), sql]))
            .stdout,
        deleteR2Object: async (key) => {
          await executeFile(
            "wrangler",
            buildR2DeleteArgs({
              bucket,
              key,
              target,
              config,
              persistTo,
            }),
          );
        },
        runD1Sql: async () => {
          await writeFile(file, `${recordSql}\n${accessSql}`, {
            mode: 0o600,
          });
          await executeFile("wrangler", [...sqlArgsBase, "--file", file]);
        },
      },
      { tenantId, seed, organizationName },
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
};
if (process.argv[1]?.endsWith("teardown-records.ts")) await main();
