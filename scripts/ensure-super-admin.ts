import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { isEmailAddress } from "../src/adapter/config/parsePaidSaasConfig.js";
import { Pbkdf2PasswordHasher } from "../src/adapter/security/Pbkdf2PasswordHasher.js";
import {
  isPaidSaasEnabled,
  type ProductionEnv,
} from "./production-settings.js";

export type SuperAdminPasswordHasher = {
  hash(password: string): Promise<string>;
};

const sqlText = (value: string): string => `'${value.replaceAll("'", "''")}'`;

export const superAdminSql = (email: string, passwordHash: string): string =>
  [
    "INSERT OR IGNORE INTO role (id,tenant_id,name,kind,permissions) VALUES ('role-superAdmin',NULL,'SuperAdmin','superAdmin','[\"manageTenants\"]');",
    `INSERT INTO user_account (id,tenant_id,email,name,password_hash,status) SELECT 'user-superAdmin',NULL,${sqlText(email)},'SuperAdmin',${sqlText(passwordHash)},'active' WHERE NOT EXISTS (SELECT 1 FROM user_account WHERE id = 'user-superAdmin');`,
    "INSERT OR IGNORE INTO user_role (user_id,role_id) VALUES ('user-superAdmin','role-superAdmin');",
    "",
  ].join("\n");

export const superAdminSqlFor = async (
  env: ProductionEnv,
  hasher: SuperAdminPasswordHasher = new Pbkdf2PasswordHasher(),
): Promise<string> => {
  if (!isPaidSaasEnabled(env)) return "";
  const email = (env.SUPER_ADMIN_EMAIL ?? "").trim();
  if (!isEmailAddress(email))
    throw new Error("SUPER_ADMIN_EMAIL must be an email address");
  const password = randomBytes(32).toString("base64");
  return superAdminSql(email, await hasher.hash(password));
};

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href
)
  process.stdout.write(await superAdminSqlFor(process.env));
