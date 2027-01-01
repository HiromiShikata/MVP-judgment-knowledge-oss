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
  for (const migrationFile of (await readdir("migrations"))
    .filter((file) => file.endsWith(".sql"))
    .sort()
    .map((file) => `migrations/${file}`)) {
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
  tenantName: "架空工房株式会社",
  loginMethods: ["password", "google"],
  superAdmin: {
    email: "admin@example.test",
    name: "管理者 架空",
    password,
  },
  ownerUser: {
    email: "owner@example.test",
    name: "所有者 架空",
    password,
  },
  seedJudgmentCases,
});
await platform.env.DB.prepare(
  "INSERT OR IGNORE INTO document (id, tenant_id, title, kind, url, status, extraction_started_at) VALUES ('e2e-stale-document', 'sample', 'E2E抽出専用 stale retry', 'url', 'https://example.com/e2e-stale.pdf', 'extracting', '2000-01-01T00:00:00.000Z')",
).run();
const seededOwner =
  await dependencies.userRepository.findUserByEmail("owner@example.test");
if (seededOwner) {
  const seededOrganizationIds = [
    ...new Set(
      seedJudgmentCases.map((item) => `org-sample-${item.organization}`),
    ),
  ];
  await dependencies.userRepository.updateUser({
    ...seededOwner,
    organizationIds: [
      ...new Set([...seededOwner.organizationIds, ...seededOrganizationIds]),
    ],
  });
}
await platform.dispose();
