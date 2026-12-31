import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const runTeardown = (
  options: { failRecords?: boolean; omitWorker?: boolean } = {},
) => {
  const dir = mkdtempSync(join(tmpdir(), "teardown-test-"));
  const log = join(dir, "log");
  try {
    const stub = `#!/bin/sh
printf '%s\\n' "$0 $*" >> "$STUB_LOG"
if [ "$FAIL_RECORDS" = 1 ] && [ "$1" = teardown:records ]; then exit 1; fi
exit 0
`;
    writeFileSync(join(dir, "npx"), stub, { mode: 0o755 });
    writeFileSync(join(dir, "pnpm"), stub, { mode: 0o755 });
    writeFileSync(log, "");
    const result = spawnSync(
      "bash",
      [
        "scripts/cloudflare-remote-teardown.sh",
        ...(options.omitWorker ? [] : ["--worker", "example-worker-remote"]),
        "--d1",
        "example-db-remote",
        "--bucket",
        "example-documents-remote",
        "--config",
        "/tmp/x/wrangler.toml",
        "--tenant-id",
        "sample",
        "--organization-name",
        "Example Organization",
      ],
      {
        env: {
          ...process.env,
          PATH: `${dir}:/usr/bin:/bin`,
          STUB_LOG: log,
          FAIL_RECORDS: options.failRecords ? "1" : "0",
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

describe("remote Cloudflare teardown", () => {
  it("deletes resources in order and reads them back", () => {
    const { status, lines } = runTeardown();
    expect(status).toBe(0);
    const indices = [
      "wrangler delete",
      "teardown:records",
      "r2 bucket delete",
      "d1 delete",
      "d1 list",
      "r2 bucket list",
      "deployments list",
    ].map((command) => lines.findIndex((line) => line.includes(command)));
    expect(indices.every((index) => index >= 0)).toBe(true);
    for (let index = 1; index < indices.length; index++)
      expect(indices[index]).toBeGreaterThan(indices[index - 1]);
  });

  it("stops before deleting buckets and databases when record teardown fails", () => {
    const { status, lines } = runTeardown({ failRecords: true });
    expect(status).not.toBe(0);
    expect(lines.some((line) => line.includes("teardown:records"))).toBe(true);
    expect(
      lines.some(
        (line) =>
          line.includes("r2 bucket delete") || line.includes("d1 delete"),
      ),
    ).toBe(false);
  });

  it("refuses to run without a worker", () => {
    const { status, lines } = runTeardown({ omitWorker: true });
    expect(status).not.toBe(0);
    expect(lines).toEqual([]);
  });
});
