import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  productionSecretNames,
  productionVarNames,
} from "./production-settings.js";

const workflow = readFileSync(
  fileURLToPath(
    new URL("../.github/workflows/deploy-production.yml", import.meta.url),
  ),
  "utf8",
);

const passedNames = (kind: "vars" | "secrets"): string[] =>
  [
    ...workflow.matchAll(
      /^ {6}([A-Z0-9_]+): \$\{\{ (vars|secrets)\.([A-Z0-9_]+) \}\}$/gm,
    ),
  ]
    .filter((match) => match[2] === kind && match[1] === match[3])
    .map((match) => match[1] ?? "");

describe("deploy-production.yml", () => {
  it("passes every production variable that the settings check reads", () => {
    const passed = passedNames("vars");

    expect(productionVarNames.filter((name) => !passed.includes(name))).toEqual(
      [],
    );
  });

  it("passes every production secret that the settings check reads", () => {
    const passed = passedNames("secrets");

    expect(
      productionSecretNames.filter((name) => !passed.includes(name)),
    ).toEqual([]);
  });

  it("runs the production job only in the production environment", () => {
    expect(workflow).toMatch(/^ {4}environment: production$/m);
    expect(workflow).toMatch(
      /^ {4}if: inputs\.target == 'production' && github\.ref == 'refs\/heads\/main'$/m,
    );
  });
});
