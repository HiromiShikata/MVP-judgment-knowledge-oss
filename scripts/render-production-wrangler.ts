import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import {
  productionSettingProblems,
  productionVarNames,
} from "./production-settings.js";

const localDatabaseId = "local-development";

const customDomainRoute = (appBaseUrl: string): string => {
  if (appBaseUrl.trim() === "") return "";
  let hostname: string;
  try {
    hostname = new URL(appBaseUrl).hostname;
  } catch {
    throw new Error("APP_BASE_URL must be an absolute URL");
  }
  return `[[routes]]\npattern = ${JSON.stringify(hostname)}\ncustom_domain = true\n`;
};

export const renderProductionWranglerToml = (
  source: string,
  env: Record<string, string | undefined>,
): string => {
  if ((env.PRODUCTION_D1_DATABASE_ID ?? "").trim() === "")
    throw new Error(
      "Missing production configuration: PRODUCTION_D1_DATABASE_ID",
    );
  const problems = productionSettingProblems(env);
  if (problems.length > 0) throw new Error(problems.join("\n"));
  const varsIndex = source.indexOf("\n[vars]\n");
  if (varsIndex < 0) throw new Error("wrangler.toml has no [vars] section");
  const bindingsSource = source.slice(0, varsIndex);
  const databaseLine = `database_id = "${localDatabaseId}"`;
  if (!bindingsSource.includes(databaseLine))
    throw new Error(`wrangler.toml has no ${databaseLine} line`);
  const bindings = bindingsSource.replace(
    databaseLine,
    `database_id = ${JSON.stringify(env.PRODUCTION_D1_DATABASE_ID)}`,
  );
  const route = customDomainRoute(env.APP_BASE_URL ?? "");
  const ai =
    env.CONSULTATION_MATCHER === "workers-ai" ? '\n[ai]\nbinding = "AI"\n' : "";
  const vars = productionVarNames
    .map(
      (name) =>
        `${name} = ${JSON.stringify(env[name] ?? (name === "AI_DAILY_CONSULTATION_LIMIT" ? "100" : name === "AI_DAILY_EXTRACTION_LIMIT" ? "20" : ""))}`,
    )
    .join("\n");
  return `${bindings}\n${ai}${route}[vars]\n${vars}\n`;
};

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href
)
  writeFileSync(
    "wrangler.production.toml",
    renderProductionWranglerToml(
      readFileSync("wrangler.toml", "utf8"),
      process.env,
    ),
  );
