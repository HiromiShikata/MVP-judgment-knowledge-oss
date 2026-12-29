import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";
import {
  isPaidSaasEnabled,
  type ProductionEnv,
  paidSaasSecretNames,
} from "./production-settings.js";

export type WranglerRun = (args: string[], input: string) => Promise<number>;

export const productionSecretPutArgs = (name: string): string[] => [
  "secret",
  "put",
  name,
  "--config",
  "wrangler.production.toml",
];

export const putProductionSecrets = async (
  env: ProductionEnv,
  runWrangler: WranglerRun,
): Promise<string[]> => {
  if (!isPaidSaasEnabled(env)) return [];
  const put: string[] = [];
  for (const name of paidSaasSecretNames) {
    const value = env[name] ?? "";
    const exitCode = await runWrangler(productionSecretPutArgs(name), value);
    if (exitCode !== 0)
      throw new Error(
        `wrangler secret put ${name} exited with code ${exitCode}`,
      );
    put.push(name);
  }
  return put;
};

const runWranglerWithStdin: WranglerRun = (args, input) =>
  new Promise((resolve, reject) => {
    const child = spawn("pnpm", ["exec", "wrangler", ...args], {
      stdio: ["pipe", "ignore", "ignore"],
    });
    child.on("error", reject);
    child.on("close", (code) => resolve(code ?? 1));
    child.stdin.end(input);
  });

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const put = await putProductionSecrets(process.env, runWranglerWithStdin);
  if (put.length === 0)
    console.log("PAID_SAAS_ENABLED is not true, no production secret was put.");
  else console.log(`Put production secrets: ${put.join(", ")}`);
}
