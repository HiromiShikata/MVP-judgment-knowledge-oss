import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export type CheckRun = {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
};

export const commitCheckProblems = (
  checkRuns: CheckRun[],
  ignoredNames: string[],
): string[] => {
  const latestRuns = new Map<string, CheckRun>();
  for (const run of checkRuns) {
    if (ignoredNames.includes(run.name)) continue;
    const latest = latestRuns.get(run.name);
    if (latest === undefined || run.id > latest.id)
      latestRuns.set(run.name, run);
  }

  if (latestRuns.size === 0) return ["No commit checks remain to verify"];

  return [...latestRuns.values()]
    .filter((run) => run.status !== "completed" || run.conclusion !== "success")
    .map((run) => `Commit check is not successful: ${run.name}`);
};

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const input = JSON.parse(readFileSync(0, "utf8")) as {
    check_runs: CheckRun[];
  };
  const problems = commitCheckProblems(input.check_runs, process.argv.slice(2));
  if (problems.length > 0) {
    for (const problem of problems) console.error(problem);
    process.exit(1);
  }
  console.log("All commit checks passed.");
}
