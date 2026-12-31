import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const runSetup = (existingDatabase = false) => {
  const dir = mkdtempSync(join(tmpdir(), "setup-test-"));
  const log = join(dir, "log");
  try {
    writeFileSync(
      join(dir, "npx"),
      `#!/bin/sh
printf '%s\\n' "$0 $*" >> "$STUB_LOG"
case "$*" in
  "wrangler d1 list"*) if [ "$EXISTING_DATABASE" = 1 ]; then echo '[{"name":"example-db-remote"}]'; else echo '[]'; fi ;;
  "wrangler r2 bucket list"*) echo '[]' ;;
  "wrangler d1 create"*) echo 'database_id = "11111111-2222-3333-4444-555555555555"' ;;
esac
exit 0
`,
      { mode: 0o755 },
    );
    writeFileSync(
      join(dir, "pnpm"),
      `#!/bin/sh
printf '%s D1_DATABASE_ID=%s\\n' "$0 $*" "$D1_DATABASE_ID" >> "$STUB_LOG"
exit 0
`,
      { mode: 0o755 },
    );
    writeFileSync(log, "");
    const result = spawnSync(
      "bash",
      [
        "scripts/cloudflare-remote-setup.sh",
        "--d1",
        "example-db-remote",
        "--bucket",
        "example-documents-remote",
      ],
      {
        env: {
          ...process.env,
          PATH: `${dir}:/usr/bin:/bin`,
          STUB_LOG: log,
          EXISTING_DATABASE: existingDatabase ? "1" : "0",
        },
        encoding: "utf8",
      },
    );
    return {
      status: result.status,
      lines: readFileSync(log, "utf8").split("\n").filter(Boolean),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

describe("remote Cloudflare setup", () => {
  it("checks names, creates resources, renders the ID and builds without deploying", () => {
    const { status, lines } = runSetup();
    expect(status).toBe(0);
    const d1List = lines.findIndex((line) => line.includes("wrangler d1 list"));
    const r2List = lines.findIndex((line) =>
      line.includes("wrangler r2 bucket list"),
    );
    const d1Create = lines.findIndex((line) =>
      line.includes("wrangler d1 create"),
    );
    const r2Create = lines.findIndex((line) =>
      line.includes("wrangler r2 bucket create"),
    );
    const render = lines.findIndex((line) =>
      line.includes("pnpm render:wrangler"),
    );
    const build = lines.findIndex((line) => line.includes("pnpm build"));
    expect(Math.min(d1List, r2List)).toBeGreaterThanOrEqual(0);
    expect(d1Create).toBeGreaterThan(Math.max(d1List, r2List));
    expect(r2Create).toBeGreaterThan(d1Create);
    expect(render).toBeGreaterThan(r2Create);
    expect(lines[render]).toContain(
      "D1_DATABASE_ID=11111111-2222-3333-4444-555555555555",
    );
    expect(build).toBeGreaterThan(render);
    expect(lines.some((line) => line.includes("wrangler deploy"))).toBe(false);
  });

  it("refuses to create an existing database", () => {
    const { status, lines } = runSetup(true);
    expect(status).not.toBe(0);
    expect(lines.some((line) => line.includes("wrangler d1 list"))).toBe(true);
    expect(lines.some((line) => line.includes("wrangler d1 create"))).toBe(
      false,
    );
  });
});
