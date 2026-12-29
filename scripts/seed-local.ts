import { readdir, readFile } from "node:fs/promises";
import { getPlatformProxy } from "wrangler";
import {
  createD1Dependencies,
  type WorkerEnv,
} from "../src/adapter/repository/createD1Dependencies.js";
import type { SeedJudgmentCaseFile } from "../src/domain/seed/SeedJudgmentCaseFile.js";
import { bootstrapTenant } from "../src/domain/usecase/bootstrapTenant.js";

const password = process.env.SEED_SUPERADMIN_PASSWORD;
if (!password) throw new Error("SEED_SUPERADMIN_PASSWORD is required");
const persistDirectory = process.env.PERSIST_DIR
  ? `${process.env.PERSIST_DIR}/v3`
  : undefined;
const platform = await getPlatformProxy<WorkerEnv>({
  persist: persistDirectory ? { path: persistDirectory } : true,
});
const schema = await platform.env.DB.prepare(
  "SELECT name FROM sqlite_master WHERE type='table' AND name='tenant'",
).first();
if (schema === null) {
  const migrationFiles = (await readdir("migrations"))
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => `migrations/${name}`);
  for (const migrationFile of migrationFiles) {
    const migration = await readFile(migrationFile, "utf8");
    for (const statement of migration
      .split(";")
      .map((value) => value.trim())
      .filter(Boolean))
      await platform.env.DB.prepare(statement).bind().run();
  }
}
const dependencies = createD1Dependencies(platform.env);
const seedJudgmentCases = JSON.parse(
  await readFile("data/seed/judgment-cases.json", "utf8"),
) as SeedJudgmentCaseFile[];
await bootstrapTenant(dependencies, {
  tenantId: "sample",
  tenantName: "サンプル株式会社",
  loginMethods: ["password", "google"],
  superAdmin: {
    email: "admin@example.test",
    name: "管理者 サンプル",
    password,
  },
  ownerUser: {
    email: "owner@example.test",
    name: "所有者 サンプル",
    password,
  },
  seedJudgmentCases,
});
await platform.dispose();
