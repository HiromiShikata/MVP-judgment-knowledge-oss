import { readdir, readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { Pbkdf2PasswordHasher } from "../../src/adapter/security/Pbkdf2PasswordHasher.js";
import type { SeedJudgmentCaseFile } from "../../src/domain/seed/SeedJudgmentCaseFile.js";
import { buildProvisionSql } from "./buildProvisionSql.js";

const projectRoot = fileURLToPath(new URL("../..", import.meta.url));

it("applies provisioning SQL with foreign-key enforcement enabled", async () => {
  const database = new DatabaseSync(":memory:");
  database.exec("PRAGMA foreign_keys = ON");

  const migrationDirectory = `${projectRoot}/migrations`;
  const migrationFiles = (await readdir(migrationDirectory))
    .filter((file) => file.endsWith(".sql"))
    .sort();
  for (const migrationFile of migrationFiles) {
    const migration = await readFile(
      `${migrationDirectory}/${migrationFile}`,
      "utf8",
    );
    for (const statement of migration
      .split(";")
      .map((value) => value.trim())
      .filter(Boolean)) {
      database.exec(statement);
    }
  }

  const seedJudgmentCases = JSON.parse(
    await readFile(`${projectRoot}/data/seed/judgment-cases.json`, "utf8"),
  ) as SeedJudgmentCaseFile[];
  const sql = await buildProvisionSql(
    {
      tenantId: "sample",
      tenantName: "Example Tenant",
      superAdmin: {
        email: "admin@example.test",
        name: "Admin",
        password: "example-super-admin-password-1234",
      },
      owner: {
        email: "owner@example.test",
        name: "Owner",
        password: "example-owner-password-1234",
      },
      member: {
        email: "member@example.test",
        name: "Member",
        password: "example-member-password-1234",
      },
    },
    seedJudgmentCases,
    new Pbkdf2PasswordHasher(1000),
  );

  for (const statement of sql
    .split(";")
    .map((value) => value.trim())
    .filter(Boolean)) {
    database.exec(statement);
  }

  expect(
    database.prepare("SELECT COUNT(*) AS count FROM tenant").get(),
  ).toEqual({
    count: 1,
  });
  expect(
    database.prepare("SELECT COUNT(*) AS count FROM user_account").get(),
  ).toEqual({ count: 3 });
  expect(database.prepare("SELECT COUNT(*) AS count FROM role").get()).toEqual({
    count: 3,
  });
  expect(
    database.prepare("SELECT COUNT(*) AS count FROM judgment_case").get(),
  ).toEqual({ count: 24 });
  expect(database.prepare("PRAGMA foreign_key_check").all()).toHaveLength(0);

  database.close();
});
