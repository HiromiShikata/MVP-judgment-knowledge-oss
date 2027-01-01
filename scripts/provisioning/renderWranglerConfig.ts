import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parse, stringify } from "smol-toml";

type WranglerConfigInput = {
  workerName: string;
  databaseName: string;
  databaseId: string;
  bucketName: string;
  previewBucketName?: string;
  projectRoot: string;
  consultationMatcher: "anthropic" | "none" | "workers-ai";
  consultationDailyLimit?: string;
  extractionDailyLimit?: string;
};

type WranglerBinding = Record<string, string>;
type WranglerConfig = Record<string, unknown> & {
  d1_databases?: WranglerBinding[];
  r2_buckets?: WranglerBinding[];
  assets?: Record<string, unknown>;
  vars?: Record<string, string>;
  ai?: WranglerBinding;
};

const resourceName = (value: string, field: string) => {
  if (!/^[a-z0-9-]{1,63}$/.test(value))
    throw new Error(`${field} must be a lowercase resource name`);
  return value;
};

export const renderWranglerConfig = (input: WranglerConfigInput): string => {
  resourceName(input.workerName, "workerName");
  resourceName(input.databaseName, "databaseName");
  resourceName(input.bucketName, "bucketName");
  if (input.previewBucketName)
    resourceName(input.previewBucketName, "previewBucketName");
  if (
    !input.databaseId ||
    (input.databaseId === "local-development" &&
      input.databaseName !== "mvp-judgment-knowledge")
  )
    throw new Error("databaseId is invalid for a remote configuration");
  if (
    !(["anthropic", "none", "workers-ai"] as string[]).includes(
      input.consultationMatcher,
    )
  )
    throw new Error(
      `unsupported consultation matcher: ${input.consultationMatcher}`,
    );

  const root = path.resolve(input.projectRoot);
  const config = parse(
    readFileSync(path.join(root, "wrangler.toml"), "utf8"),
  ) as WranglerConfig;
  const d1 = config.d1_databases?.find((database) => database.binding === "DB");
  const r2 = config.r2_buckets?.find(
    (bucket) => bucket.binding === "DOCUMENTS",
  );
  if (!d1 || !r2 || !config.assets)
    throw new Error("wrangler.toml is missing required bindings or assets");

  config.name = input.workerName;
  config.main = path.join(root, "src/worker/index.ts");
  d1.database_name = input.databaseName;
  d1.database_id = input.databaseId;
  d1.migrations_dir = path.join(root, "migrations");
  r2.bucket_name = input.bucketName;
  if (input.previewBucketName) r2.preview_bucket_name = input.previewBucketName;
  else delete r2.preview_bucket_name;
  config.assets = {
    directory: path.join(root, "web/dist"),
    binding: "ASSETS",
    ...Object.fromEntries(
      Object.entries(config.assets).filter(
        ([key]) => key !== "directory" && key !== "binding",
      ),
    ),
  };

  const otherVars = Object.fromEntries(
    Object.entries(config.vars ?? {}).filter(
      ([key]) =>
        key !== "CONSULTATION_MATCHER" &&
        key !== "AI_DAILY_CONSULTATION_LIMIT" &&
        key !== "AI_DAILY_EXTRACTION_LIMIT",
    ),
  );
  config.vars = {
    CONSULTATION_MATCHER: input.consultationMatcher,
    ...otherVars,
  };
  delete config.ai;
  if (input.consultationMatcher === "workers-ai") {
    config.ai = { binding: "AI" };
    config.vars.AI_DAILY_CONSULTATION_LIMIT =
      input.consultationDailyLimit ?? "100";
    config.vars.AI_DAILY_EXTRACTION_LIMIT = input.extractionDailyLimit ?? "20";
  }

  return stringify(config).replace('[ "/api/*" ]', '["/api/*"]');
};

if (process.argv[1]?.endsWith("renderWranglerConfig.ts")) {
  const values = process.argv.slice(2);
  const outputPath = values.at(-1);
  const read = (name: string) =>
    process.env[name] ??
    (() => {
      throw new Error(`${name} is required`);
    })();
  if (!outputPath) throw new Error("output path is required");
  writeFileSync(
    outputPath,
    renderWranglerConfig({
      workerName: read("WORKER_NAME"),
      databaseName: read("D1_DATABASE_NAME"),
      databaseId: read("D1_DATABASE_ID"),
      bucketName: read("R2_BUCKET_NAME"),
      previewBucketName: process.env.R2_PREVIEW_BUCKET_NAME,
      consultationMatcher: (process.env.CONSULTATION_MATCHER ?? "none") as
        | "anthropic"
        | "none"
        | "workers-ai",
      consultationDailyLimit: process.env.AI_DAILY_CONSULTATION_LIMIT,
      extractionDailyLimit: process.env.AI_DAILY_EXTRACTION_LIMIT,
      projectRoot: process.cwd(),
    }),
  );
}
