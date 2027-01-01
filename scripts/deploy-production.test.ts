import { Buffer } from "node:buffer";
import { execFile } from "node:child_process";
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repositoryRoot = fileURLToPath(new URL("..", import.meta.url));
const scriptPath = join(repositoryRoot, "scripts/deploy-production.sh");
const secretNames = [
  "CLOUDFLARE_API_TOKEN",
  "SECRET_ENCRYPTION_KEY",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "SES_ACCESS_KEY_ID",
  "SES_SECRET_ACCESS_KEY",
  "ANTHROPIC_API_KEY",
];

const plan = {
  code: "standard",
  name: "標準",
  description: "説明",
  priceTaxIncludedYen: 11000,
  priceTaxExcludedYen: 10000,
  stripePriceId: "price_1",
  userLimit: 5,
  consultationLimitPerPeriod: 100,
  documentExtractionLimitPerPeriod: 10,
};

const fakeSecrets: Record<string, string> = {
  CLOUDFLARE_API_TOKEN: "fake-cloudflare-token-for-script-test",
  SECRET_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64"),
  STRIPE_SECRET_KEY: "fake-stripe-secret-for-script-test",
  STRIPE_WEBHOOK_SECRET: "fake-webhook-secret-for-script-test",
  SES_ACCESS_KEY_ID: "fake-ses-key-id-for-script-test",
  SES_SECRET_ACCESS_KEY: "fake-ses-secret-for-script-test",
  ANTHROPIC_API_KEY: "fake-anthropic-key-for-script-test",
};

const plainValues: Record<string, string> = {
  CLOUDFLARE_ACCOUNT_ID: "fake-account-id-for-script-test",
  PRODUCTION_D1_DATABASE_ID: "00000000-0000-0000-0000-000000000001",
  APP_BASE_URL: "https://app.example.test",
  ERROR_NOTIFICATION_TO: "ops@example.test",
  TERMS_OF_SERVICE_VERSION: "2026-01",
  PRIVACY_POLICY_VERSION: "2026-01",
  COMMERCIAL_TRANSACTIONS_VERSION: "2026-01",
  SUBSCRIPTION_PLANS_JSON: JSON.stringify([plan]),
  SES_REGION: "ap-northeast-1",
  MAIL_FROM_ADDRESS: "noreply@example.test",
  SES_ENDPOINT_URL: "https://email.example.test",
  TENANT_DATA_DELETION_ENABLED: "false",
  CONTACT_EMAIL: "contact@example.test",
  SUPER_ADMIN_EMAIL: "admin@example.test",
  STRIPE_TAX_RATE_ID: "txr_script_test",
};

const flagOffEnv = (): Record<string, string> => ({
  CLOUDFLARE_API_TOKEN: fakeSecrets.CLOUDFLARE_API_TOKEN,
  CLOUDFLARE_ACCOUNT_ID: plainValues.CLOUDFLARE_ACCOUNT_ID,
  PRODUCTION_D1_DATABASE_ID: plainValues.PRODUCTION_D1_DATABASE_ID,
  PAID_SAAS_ENABLED: "false",
});

const flagOnEnv = (): Record<string, string> => ({
  ...fakeSecrets,
  ...plainValues,
  PAID_SAAS_ENABLED: "true",
});

const stubPnpmSource = (): string => `#!/usr/bin/env bash
set -u
visible=""
for name in ${secretNames.join(" ")}; do
  if [ -n "\${!name:-}" ]; then visible="$visible $name"; fi
done
record() { echo "$1 | secrets:\${visible:-none}" >> "$STUB_LOG"; }
case "$1" in
  install|typecheck|lint|test|build)
    record "pnpm $*"
    exit 0
    ;;
  exec)
    case "$2" in
      tsx)
        record "pnpm $*"
        case "$3" in
          scripts/production-settings.ts)
            if [ "\${STUB_FAIL_STEP:-}" = "settings" ]; then
              for name in ${secretNames.join(" ")}; do
                if [ -z "\${!name:-}" ]; then echo "$name"; fi
              done
              exit 1
            fi
            exit 0
            ;;
          scripts/render-production-wrangler.ts)
            if [ "\${STUB_FAIL_STEP:-}" = "render" ]; then exit 1; fi
            exit 0
            ;;
          scripts/put-production-secrets.ts)
            if [ "\${STUB_FAIL_STEP:-}" = "put" ]; then exit 1; fi
            exit 0
            ;;
          scripts/ensure-super-admin.ts)
            echo "SELECT 1;"
            exit 0
            ;;
        esac
        exit 9
        ;;
      wrangler)
        if [ "$3" = "d1" ]; then
          echo "wrangler d1 $4 $5" >> "$STUB_LOG"
          if [ "$4" = "migrations" ] && [ "\${STUB_FAIL_STEP:-}" = "d1" ]; then exit 1; fi
          if [ "$4" = "execute" ] && [ "\${STUB_FAIL_STEP:-}" = "superadmin" ]; then exit 1; fi
          exit 0
        fi
        echo "wrangler $3" >> "$STUB_LOG"
        exit 0
        ;;
    esac
    ;;
esac
echo "unexpected: $*" >> "$STUB_LOG"
exit 9
`;

const runDeploy = async (args: string[], env: Record<string, string>) => {
  const stubDirectory = mkdtempSync(join(tmpdir(), "deploy-stub-"));
  const stubPath = join(stubDirectory, "pnpm");
  writeFileSync(stubPath, stubPnpmSource());
  chmodSync(stubPath, 0o755);
  const logPath = join(stubDirectory, "calls.log");
  writeFileSync(logPath, "");
  const outcome = await new Promise<{ code: number; output: string }>(
    (resolve) => {
      execFile(
        "bash",
        [scriptPath, ...args],
        {
          cwd: repositoryRoot,
          env: {
            HOME: process.env.HOME ?? "",
            LANG: process.env.LANG ?? "C.UTF-8",
            PATH: `${stubDirectory}:${process.env.PATH ?? ""}`,
            STUB_LOG: logPath,
            ...env,
          },
        },
        (error, stdout, stderr) =>
          resolve({
            code: error === null ? 0 : (error.code as number),
            output: `${stdout}${stderr}`,
          }),
      );
    },
  );
  const calls = readFileSync(logPath, "utf8")
    .trim()
    .split("\n")
    .filter(Boolean);
  rmSync(stubDirectory, { recursive: true, force: true });
  return { ...outcome, calls };
};

const settingsCall = "pnpm exec tsx scripts/production-settings.ts";
const checkCalls = ["pnpm install --frozen-lockfile", settingsCall];
const buildCalls = [
  "pnpm build",
  "pnpm exec tsx scripts/render-production-wrangler.ts",
];
const finishCalls = [
  "wrangler d1 migrations apply",
  "pnpm exec tsx scripts/put-production-secrets.ts",
  "wrangler deploy",
];
const superAdminCalls = [
  "pnpm exec tsx scripts/ensure-super-admin.ts",
  "wrangler d1 execute DB",
];

describe("scripts/deploy-production.sh", () => {
  it.each([
    {
      name: "flag off runs every step and deploys",
      args: ["production"],
      env: flagOffEnv(),
      stubFailStep: "",
      exitCode: 0,
      expectedCalls: [...checkCalls, ...buildCalls, ...finishCalls],
      outputIncludes: "deploy completed",
    },
    {
      name: "flag on with every value runs every step in order and deploys",
      args: ["production"],
      env: flagOnEnv(),
      stubFailStep: "",
      exitCode: 0,
      expectedCalls: [
        ...checkCalls,
        ...buildCalls,
        "wrangler d1 migrations apply",
        ...superAdminCalls,
        "pnpm exec tsx scripts/put-production-secrets.ts",
        "wrangler deploy",
      ],
      outputIncludes: "deploy completed",
    },
    {
      name: "a failed SuperAdmin creation stops before the secrets and the deploy",
      args: ["production"],
      env: flagOnEnv(),
      stubFailStep: "superadmin",
      exitCode: 1,
      expectedCalls: [
        ...checkCalls,
        ...buildCalls,
        "wrangler d1 migrations apply",
        ...superAdminCalls,
      ],
      outputIncludes:
        "deploy failed at step: create the first SuperAdmin when it does not exist",
    },
    {
      name: "one missing secret stops at the settings check before any change",
      args: ["production"],
      env: (() => {
        const env = flagOnEnv();
        delete env.STRIPE_WEBHOOK_SECRET;
        return env;
      })(),
      stubFailStep: "settings",
      exitCode: 1,
      expectedCalls: checkCalls,
      outputIncludes: "STRIPE_WEBHOOK_SECRET",
    },
    {
      name: "a failed production settings check stops before any change",
      args: ["production"],
      env: flagOnEnv(),
      stubFailStep: "settings",
      exitCode: 1,
      expectedCalls: checkCalls,
      outputIncludes:
        "deploy failed at step: check production settings before any change",
    },
    {
      name: "a missing bash-checked variable stops before the production steps",
      args: ["production"],
      env: (() => {
        const env = flagOnEnv();
        delete env.CLOUDFLARE_API_TOKEN;
        return env;
      })(),
      stubFailStep: "",
      exitCode: 1,
      expectedCalls: ["pnpm install --frozen-lockfile"],
      outputIncludes: "CLOUDFLARE_API_TOKEN",
    },
    {
      name: "a failed build stops before the migrations and the deploy",
      args: ["production"],
      env: flagOnEnv(),
      stubFailStep: "render",
      exitCode: 1,
      expectedCalls: [...checkCalls, ...buildCalls],
      outputIncludes:
        "deploy failed at step: render production wrangler config",
    },
    {
      name: "a failed D1 migration stops before the secrets and the deploy",
      args: ["production"],
      env: flagOnEnv(),
      stubFailStep: "d1",
      exitCode: 1,
      expectedCalls: [
        ...checkCalls,
        ...buildCalls,
        "wrangler d1 migrations apply",
      ],
      outputIncludes: "deploy failed at step: D1 migrations",
    },
    {
      name: "a missing argument stops before any step",
      args: [] as string[],
      env: flagOnEnv(),
      stubFailStep: "",
      exitCode: 2,
      expectedCalls: [] as string[],
      outputIncludes: "usage: scripts/deploy-production.sh production",
    },
  ])(
    "$name",
    async ({
      args,
      env,
      stubFailStep,
      exitCode,
      expectedCalls,
      outputIncludes,
    }) => {
      const outcome = await runDeploy(args, {
        ...env,
        ...(stubFailStep === "" ? {} : { STUB_FAIL_STEP: stubFailStep }),
      });
      expect(outcome.code).toBe(exitCode);
      expect(
        outcome.calls.map((call) => call.replace(/ \| secrets:.*$/, "")),
      ).toEqual(expectedCalls);
      expect(outcome.output).toContain(outputIncludes);
      for (const name of secretNames)
        expect(outcome.output).not.toContain(fakeSecrets[name]);
      expect(
        outcome.calls
          .filter((call) => /^pnpm build\b/.test(call))
          .every((call) => call.endsWith("secrets:none")),
      ).toBe(true);
    },
  );
});
