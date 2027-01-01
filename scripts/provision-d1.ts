import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { buildProvisionSql } from "./provisioning/buildProvisionSql.js";
import {
  decideProvisionAction,
  type ExistingState,
} from "./provisioning/decideProvisionAction.js";

const executeFile = promisify(execFile);
type Target = "local" | "remote";
type Operation = "migrations" | "state" | "sql-file";
type WranglerArgsInput = {
  operation: Operation;
  target: Target;
  config: string;
  database: string;
  sqlFile?: string;
  persistTo?: string;
  passwords: Record<string, string>;
  tenantId?: string;
};

export const buildWranglerArgs = (input: WranglerArgsInput): string[] => {
  const targetFlag = `--${input.target}`;
  const common = [input.database, targetFlag, "--config", input.config];
  if (input.persistTo) common.push("--persist-to", input.persistTo);
  if (input.operation === "migrations")
    return ["d1", "migrations", "apply", ...common];
  if (input.operation === "sql-file") {
    if (!input.sqlFile) throw new Error("sqlFile is required");
    return ["d1", "execute", ...common, "--file", input.sqlFile];
  }
  if (input.operation === "state" && !input.tenantId)
    throw new Error("--tenant-id is required");
  const tenantId = input.tenantId?.replaceAll("'", "''") ?? "";
  const stateQuery = `SELECT (SELECT COUNT(*) FROM tenant WHERE id='${tenantId}') AS tenantRows,(SELECT COUNT(*) FROM user_account WHERE id IN ('user-superAdmin','user-owner-${tenantId}','user-member')) AS userRows,(SELECT COUNT(*) FROM judgment_case WHERE tenant_id='${tenantId}') AS judgmentCaseRows,(SELECT COUNT(*) FROM tenant WHERE id='${tenantId}')=1 AS matchesExpectedTenant,(SELECT COUNT(*) FROM user_account WHERE id='user-superAdmin' AND tenant_id IS NULL)=1 AS matchesExpectedSuperAdmin,(SELECT COUNT(*) FROM user_account WHERE id='user-owner-${tenantId}' AND tenant_id='${tenantId}')=1 AS matchesExpectedOwner,(SELECT COUNT(*) FROM user_account WHERE id='user-member' AND tenant_id='${tenantId}')=1 AS matchesExpectedMember,(SELECT COUNT(*) FROM judgment_case WHERE tenant_id='${tenantId}') AS judgmentCaseCount`;
  return ["d1", "execute", ...common, "--json", "--command", stateQuery];
};

const readOptions = (argv: string[]) => {
  const options = new Map<string, string>();
  for (let index = 0; index < argv.length; index += 1) {
    const option = argv[index];
    if (option?.startsWith("--") && option !== "--dry-run")
      options.set(option, argv[++index] ?? "");
  }
  return { options, dryRun: argv.includes("--dry-run") };
};

const required = (options: Map<string, string>, name: string) => {
  const value = options.get(name);
  if (!value) throw new Error(`${name} is required`);
  return value;
};

// Reads every required option and password before any database call, so a
// missing value stops the run before Wrangler touches the database.
export const parseProvisionArgs = (
  argv: string[],
  env: Record<string, string | undefined> = process.env,
) => {
  const { options, dryRun } = readOptions(argv);
  const tenantId = required(options, "--tenant-id");
  const target = required(options, "--target") as Target;
  if (target !== "local" && target !== "remote")
    throw new Error("target must be local or remote");
  const config = required(options, "--config");
  const database = required(options, "--database");
  const persistTo = options.get("--persist-to");
  if (target === "remote" && persistTo)
    throw new Error("--persist-to is local only");
  const tenantName = required(options, "--tenant-name");
  const superAdmin = {
    email: required(options, "--super-admin-email"),
    name: required(options, "--super-admin-name"),
  };
  const owner = {
    email: required(options, "--owner-email"),
    name: required(options, "--owner-name"),
  };
  const member = {
    email: required(options, "--member-email"),
    name: required(options, "--member-name"),
  };
  const organizationName = options.get("--organization-name");
  const passwords = {
    superAdmin: env.PROVISION_SUPER_ADMIN_PASSWORD ?? "",
    owner: env.PROVISION_OWNER_PASSWORD ?? "",
    member: env.PROVISION_MEMBER_PASSWORD ?? "",
  };
  if (
    !dryRun &&
    Object.values(passwords).some((password) => password.length < 12)
  )
    throw new Error("all provision passwords must be at least 12 characters");
  return {
    options,
    dryRun,
    tenantId,
    target,
    config,
    database,
    persistTo,
    tenantName,
    superAdmin: { ...superAdmin, password: passwords.superAdmin },
    owner: { ...owner, password: passwords.owner },
    member: { ...member, password: passwords.member },
    organizationName,
    passwords,
  };
};

const runWrangler = async (args: string[]) =>
  (await executeFile("wrangler", args, { maxBuffer: 10 * 1024 * 1024 })).stdout;

const main = async () => {
  const {
    dryRun,
    tenantId,
    target,
    config,
    database,
    persistTo,
    tenantName,
    superAdmin,
    owner,
    member,
    organizationName,
    passwords,
  } = parseProvisionArgs(process.argv.slice(2));
  const migrationArgs = buildWranglerArgs({
    operation: "migrations",
    target,
    config,
    database,
    persistTo,
    passwords,
  });
  const stateArgs = buildWranglerArgs({
    operation: "state",
    target,
    config,
    database,
    persistTo,
    passwords,
    tenantId,
  });
  if (dryRun) {
    console.log(
      JSON.stringify({ migrations: migrationArgs, state: stateArgs }, null, 2),
    );
    return;
  }
  console.log(`target=${target} database=${database} step=migrations`);
  await runWrangler(migrationArgs);
  console.log(`target=${target} database=${database} step=state`);
  const stateResult = await runWrangler(stateArgs);
  const parsed = JSON.parse(stateResult) as
    | {
        results?: Array<Record<string, unknown>>;
      }
    | Array<{ results?: Array<Record<string, unknown>> }>;
  const stateRow =
    (Array.isArray(parsed) ? parsed[0]?.results?.[0] : parsed.results?.[0]) ??
    {};
  const state: ExistingState = {
    tenantRows: Number(stateRow.tenantRows ?? 0),
    userRows: Number(stateRow.userRows ?? 0),
    judgmentCaseRows: Number(stateRow.judgmentCaseRows ?? 0),
    matchesExpectedTenant: Boolean(stateRow.matchesExpectedTenant),
    matchesExpectedSuperAdmin: Boolean(stateRow.matchesExpectedSuperAdmin),
    matchesExpectedOwner: Boolean(stateRow.matchesExpectedOwner),
    matchesExpectedMember: Boolean(stateRow.matchesExpectedMember),
    judgmentCaseCount: Number(stateRow.judgmentCaseCount ?? 0),
  };
  const seed = JSON.parse(
    await readFile(path.resolve("data/seed/judgment-cases.json"), "utf8"),
  );
  const action = decideProvisionAction(state, seed.length);
  if (action.kind === "noop") {
    console.log("already provisioned");
    return;
  }
  if (action.kind === "stop") {
    console.error(action.reason);
    process.exitCode = 1;
    return;
  }
  const sql = await buildProvisionSql(
    {
      tenantId,
      tenantName,
      superAdmin,
      owner,
      member,
      organizationName,
    },
    seed,
  );
  const temporaryDirectory = await mkdtemp(
    path.join(os.tmpdir(), "mvp-provision-"),
  );
  const sqlFile = path.join(temporaryDirectory, "provision.sql");
  try {
    await writeFile(sqlFile, sql, { mode: 0o600 });
    console.log(`target=${target} database=${database} step=provision`);
    await runWrangler(
      buildWranglerArgs({
        operation: "sql-file",
        target,
        config,
        database,
        sqlFile,
        persistTo,
        passwords,
      }),
    );
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
};

if (process.argv[1]?.endsWith("provision-d1.ts")) await main();
