import { execFileSync } from "node:child_process";

export function setDocumentExtractionFeatureFlag(
  persistDir = process.env.E2E_PERSIST_DIR as string,
) {
  try {
    execFileSync(
      "npx",
      [
        "wrangler",
        "d1",
        "execute",
        "mvp-judgment-knowledge",
        "--local",
        "--persist-to",
        persistDir,
        "--command",
        "INSERT INTO feature_flag (name, enabled) VALUES ('document_extraction', 1) ON CONFLICT(name) DO UPDATE SET enabled = excluded.enabled",
        "--json",
      ],
      { encoding: "utf8", stdio: "pipe" },
    );
  } catch (error) {
    const detail = error as { stdout?: string; stderr?: string };
    throw new Error(
      `feature flag insert failed in ${persistDir}: ${detail.stderr ?? ""}${detail.stdout ?? ""}`,
    );
  }
}
