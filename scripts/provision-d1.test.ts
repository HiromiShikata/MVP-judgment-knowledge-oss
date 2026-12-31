import { describe, expect, it } from "vitest";
import { buildWranglerArgs, parseProvisionArgs } from "./provision-d1";

const config = "/tmp/example/wrangler.toml";

describe("buildWranglerArgs", () => {
  it.each([
    {
      target: "local" as const,
      expected: [
        "d1",
        "migrations",
        "apply",
        "example-db",
        "--local",
        "--config",
        config,
      ],
    },
    {
      target: "remote" as const,
      expected: [
        "d1",
        "migrations",
        "apply",
        "example-db",
        "--remote",
        "--config",
        config,
      ],
    },
  ])(
    "assembles the $target migration command exactly",
    ({ target, expected }) => {
      const args = buildWranglerArgs({
        operation: "migrations",
        target,
        config,
        database: "example-db",
        passwords: {
          superAdmin: "not-a-command-secret",
          owner: "not-a-command-secret",
          member: "not-a-command-secret",
        },
      });

      expect(args).toEqual(expected);
      expect(args.join(" ")).not.toContain("not-a-command-secret");
    },
  );

  it("assembles the local SQL file command without passwords", () => {
    const args = buildWranglerArgs({
      operation: "sql-file",
      target: "local",
      config,
      database: "example-db",
      sqlFile: "/tmp/example/provision.sql",
      passwords: {
        superAdmin: "not-a-command-secret",
        owner: "not-a-command-secret",
        member: "not-a-command-secret",
      },
    });

    expect(args).toEqual([
      "d1",
      "execute",
      "example-db",
      "--local",
      "--config",
      config,
      "--file",
      "/tmp/example/provision.sql",
    ]);
    expect(args.join(" ")).not.toContain("not-a-command-secret");
  });
});

describe("parseProvisionArgs", () => {
  it("rejects a missing tenant id before running Wrangler", () => {
    expect(() => parseProvisionArgs(["--target", "local"])).toThrow(
      "--tenant-id is required",
    );
  });

  it("returns the supplied tenant id", () => {
    expect(
      parseProvisionArgs(["--target", "local", "--tenant-id", "tenant-123"]),
    ).toMatchObject({ tenantId: "tenant-123" });
  });
});
