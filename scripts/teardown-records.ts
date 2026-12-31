import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { SeedJudgmentCaseFile } from "../src/domain/seed/SeedJudgmentCaseFile.js";
import { seedRecordIds } from "../src/domain/seed/seedRecordIds.js";
import {
  buildAttachmentKeysQuery,
  buildDocumentIdsQuery,
  buildRecordTeardownSql,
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
    if (argv[index]?.startsWith("--") && argv[index] !== "--dry-run")
      options.set(argv[index] as string, argv[++index] ?? "");
  return { options, dryRun: argv.includes("--dry-run") };
};
const required = (options: Map<string, string>, name: string) => {
  const value = options.get(name);
  if (!value) throw new Error(`${name} is required`);
  return value;
};

export const parseTeardownArgs = (argv: string[]) => {
  const { options, dryRun } = optionsFrom(argv);
  const tenantId = required(options, "--tenant-id");
  const organizationName = required(options, "--organization-name");
  return { options, dryRun, tenantId, organizationName };
};
const main = async () => {
  const { options, dryRun, tenantId, organizationName } = parseTeardownArgs(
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
  const documentQueryArgs = [
    ...queryArgs.slice(0, -1),
    buildDocumentIdsQuery(tenantId, seedIds),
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
  if (dryRun) {
    const deleteArgs = buildR2DeleteArgs({
      bucket,
      key: "<storage-key>",
      target,
      config,
      persistTo,
    });
    console.log(
      JSON.stringify(
        {
          query: queryArgs,
          documentQuery: documentQueryArgs,
          delete: deleteArgs,
          sql: [...sqlArgsBase, "--file", "<temporary-file>"],
        },
        null,
        2,
      ),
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
          await writeFile(file, buildRecordTeardownSql(tenantId, seedIds), {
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
