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

const completeArgs = [
  "--target",
  "local",
  "--config",
  config,
  "--database",
  "example-db",
  "--tenant-id",
  "tenant-123",
  "--tenant-name",
  "Example Tenant",
  "--super-admin-email",
  "super@example.test",
  "--super-admin-name",
  "Super Admin",
  "--owner-email",
  "owner@example.test",
  "--owner-name",
  "Owner",
  "--member-email",
  "member@example.test",
  "--member-name",
  "Member",
];
const validPasswords = {
  PROVISION_SUPER_ADMIN_PASSWORD: "a".repeat(12),
  PROVISION_OWNER_PASSWORD: "b".repeat(12),
  PROVISION_MEMBER_PASSWORD: "c".repeat(12),
};
const withoutOption = (argv: string[], name: string) => {
  const index = argv.indexOf(name);
  return [...argv.slice(0, index), ...argv.slice(index + 2)];
};

describe("parseProvisionArgs", () => {
  it("rejects a missing tenant id before running Wrangler", () => {
    expect(() => parseProvisionArgs(["--target", "local"])).toThrow(
      "--tenant-id is required",
    );
  });

  it("returns the supplied tenant id", () => {
    expect(parseProvisionArgs(completeArgs, validPasswords)).toMatchObject({
      tenantId: "tenant-123",
    });
  });

  it.each([
    "--config",
    "--database",
    "--tenant-name",
    "--super-admin-email",
    "--super-admin-name",
    "--owner-email",
    "--owner-name",
    "--member-email",
    "--member-name",
  ])("rejects a missing %s before any database call", (name) => {
    expect(() =>
      parseProvisionArgs(withoutOption(completeArgs, name), validPasswords),
    ).toThrow(`${name} is required`);
  });

  it.each([
    "PROVISION_SUPER_ADMIN_PASSWORD",
    "PROVISION_OWNER_PASSWORD",
    "PROVISION_MEMBER_PASSWORD",
  ])("rejects a missing %s before any database call", (name) => {
    const env = { ...validPasswords, [name]: "" };
    expect(() => parseProvisionArgs(completeArgs, env)).toThrow(
      "all provision passwords must be at least 12 characters",
    );
  });

  it("rejects a password shorter than 12 characters", () => {
    const env = { ...validPasswords, PROVISION_OWNER_PASSWORD: "a".repeat(11) };
    expect(() => parseProvisionArgs(completeArgs, env)).toThrow(
      "all provision passwords must be at least 12 characters",
    );
  });

  it("does not require passwords for a dry run", () => {
    expect(() =>
      parseProvisionArgs([...completeArgs, "--dry-run"], {}),
    ).not.toThrow();
  });
});
