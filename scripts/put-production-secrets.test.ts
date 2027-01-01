import { describe, expect, it } from "vitest";
import {
  anthropicSecretName,
  paidSaasSecretNames,
  productionSecretNames,
} from "./production-settings.js";
import {
  putProductionSecrets,
  type WranglerRun,
} from "./put-production-secrets.js";

const secretValues = (): Record<string, string> =>
  Object.fromEntries(
    productionSecretNames.map((name) => [name, `value-of-${name}`]),
  );

const recordingRun = (exitCodes: number[] = []) => {
  const calls: { args: string[]; input: string }[] = [];
  const run: WranglerRun = async (args, input) => {
    calls.push({ args, input });
    return exitCodes[calls.length - 1] ?? 0;
  };
  return { calls, run };
};

describe("putProductionSecrets", () => {
  it.each([
    {
      name: "flag off puts no secret",
      flag: "false",
      expectedNames: [],
    },
    {
      name: "flag on puts every paid secret in order",
      flag: "true",
      expectedNames: [...paidSaasSecretNames],
    },
  ])("$name", async ({ flag, expectedNames }) => {
    const { calls, run } = recordingRun();

    const put = await putProductionSecrets(
      { PAID_SAAS_ENABLED: flag, ...secretValues() },
      run,
    );

    expect(put).toEqual(expectedNames);
    expect(calls.map((call) => call.args[2])).toEqual(expectedNames);
  });

  it.each([
    {
      name: "the anthropic matcher puts its key even with the flag off",
      flag: "false",
      expectedNames: [anthropicSecretName],
    },
    {
      name: "the anthropic matcher adds its key to the paid secrets",
      flag: "true",
      expectedNames: [...paidSaasSecretNames, anthropicSecretName],
    },
  ])("$name", async ({ flag, expectedNames }) => {
    const { calls, run } = recordingRun();

    const put = await putProductionSecrets(
      {
        PAID_SAAS_ENABLED: flag,
        CONSULTATION_MATCHER: "anthropic",
        ...secretValues(),
      },
      run,
    );

    expect(put).toEqual(expectedNames);
    expect(calls.map((call) => call.args[2])).toEqual(expectedNames);
  });

  it("passes each value through stdin and never in the command arguments", async () => {
    const values = secretValues();
    const { calls, run } = recordingRun();

    await putProductionSecrets({ PAID_SAAS_ENABLED: "true", ...values }, run);

    for (const call of calls) {
      const name = call.args[2] ?? "";
      expect(call.input).toBe(values[name]);
      expect(call.args.join(" ")).not.toContain(values[name] ?? "x");
      expect(call.args.slice(0, 2)).toEqual(["secret", "put"]);
      expect(call.args.slice(3)).toEqual([
        "--config",
        "wrangler.production.toml",
      ]);
    }
  });

  it("stops at the first failing put and reports its name and exit code", async () => {
    const { calls, run } = recordingRun([0, 3]);

    await expect(
      putProductionSecrets(
        { PAID_SAAS_ENABLED: "true", ...secretValues() },
        run,
      ),
    ).rejects.toThrow(
      `wrangler secret put ${paidSaasSecretNames[1]} exited with code 3`,
    );
    expect(calls).toHaveLength(2);
  });
});
