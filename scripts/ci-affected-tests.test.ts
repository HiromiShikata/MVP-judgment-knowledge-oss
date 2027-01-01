import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const scriptPath = resolve("scripts/ci-affected-tests.sh");

type TestRepository = {
  path: string;
  baseRef: string;
};

let baseRepository: TestRepository | undefined;

function gitEnvironment(): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
  );
}

function runGit(cwd: string, args: string[]): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    env: gitEnvironment(),
  }).trim();
}

function createBaseRepository(): TestRepository {
  const path = mkdtempSync(join(tmpdir(), "ci-affected-tests-base-"));
  runGit(path, ["init", "--quiet", "-b", "main"]);
  runGit(path, ["config", "user.name", "Test Author"]);
  runGit(path, ["config", "user.email", "test@example.test"]);
  writeFileSync(join(path, "initial.txt"), "initial\n");
  runGit(path, ["add", "initial.txt"]);
  runGit(path, ["commit", "--quiet", "-m", "initial"]);
  const baseRef = runGit(path, ["rev-parse", "HEAD"]);
  return { path, baseRef };
}

beforeAll(() => {
  baseRepository = createBaseRepository();
});

afterAll(() => {
  if (baseRepository !== undefined) {
    rmSync(baseRepository.path, { recursive: true, force: true });
  }
});

function createRepository(changedFiles: string[]): TestRepository {
  if (baseRepository === undefined) {
    throw new Error("base repository was not created");
  }
  const path = mkdtempSync(join(tmpdir(), "ci-affected-tests-"));
  cpSync(baseRepository.path, path, { recursive: true });
  for (const filePath of changedFiles) {
    const fileDirectory = join(path, filePath, "..");
    mkdirSync(fileDirectory, { recursive: true });
    writeFileSync(join(path, filePath), "changed\n");
  }
  if (changedFiles.length > 0) {
    runGit(path, ["add", "."]);
    runGit(path, ["commit", "--quiet", "-m", "changed"]);
  }
  return { path, baseRef: baseRepository.baseRef };
}

function runScript(
  repository: TestRepository,
  mode: string,
  candidates: string[] = [],
  baseRef = repository.baseRef,
) {
  return spawnSync("bash", [scriptPath, mode, ...candidates], {
    cwd: repository.path,
    encoding: "utf8",
    env: { ...gitEnvironment(), CI_BASE_REF: baseRef },
  });
}

describe("ci-affected-tests.sh", () => {
  it.each([
    { changedFiles: [], expectedOutput: "all\n", baseRef: "" },
    {
      changedFiles: ["src/feature.ts", "web/page.tsx", "README.md"],
      expectedOutput: "affected\n",
    },
    { changedFiles: ["data/records.json"], expectedOutput: "all\n" },
    { changedFiles: ["migrations/0001_init.sql"], expectedOutput: "all\n" },
  ])("selects unit tests for $changedFiles", (testCase) => {
    const repository = createRepository(testCase.changedFiles);
    try {
      const result = runScript(repository, "unit", [], testCase.baseRef);
      expect(result.status).toBe(0);
      expect(result.stdout).toBe(testCase.expectedOutput);
      expect(result.stderr).toBe("");
    } finally {
      rmSync(repository.path, { recursive: true, force: true });
    }
  });

  it.each([
    {
      changedFiles: [],
      candidates: ["e2e/login.spec.ts", "e2e/home.spec.ts"],
      expectedOutput: "e2e/login.spec.ts\ne2e/home.spec.ts\n",
      baseRef: "",
    },
    {
      changedFiles: ["e2e/login.spec.ts", "README.md"],
      candidates: ["e2e/home.spec.ts", "e2e/login.spec.ts"],
      expectedOutput: "e2e/login.spec.ts\n",
    },
    {
      changedFiles: ["README.md"],
      candidates: ["e2e/login.spec.ts"],
      expectedOutput: "",
    },
    {
      changedFiles: ["src/component.ts"],
      candidates: ["e2e/login.spec.ts", "e2e/home.spec.ts"],
      expectedOutput: "e2e/login.spec.ts\ne2e/home.spec.ts\n",
    },
    {
      changedFiles: ["src/component.test.tsx"],
      candidates: ["e2e/login.spec.ts"],
      expectedOutput: "",
    },
  ])("selects e2e specs for $changedFiles", (testCase) => {
    const repository = createRepository(testCase.changedFiles);
    try {
      const result = runScript(
        repository,
        "e2e",
        testCase.candidates,
        testCase.baseRef,
      );
      expect(result.status).toBe(0);
      expect(result.stdout).toBe(testCase.expectedOutput);
      expect(result.stderr).toBe("");
    } finally {
      rmSync(repository.path, { recursive: true, force: true });
    }
  });

  it.each([
    { mode: "invalid", candidates: [] },
    { mode: "unit", candidates: [], baseRef: "missing-ref" },
  ])("rejects $mode when execution cannot proceed", (testCase) => {
    const repository = createRepository([]);
    try {
      const result = runScript(
        repository,
        testCase.mode,
        testCase.candidates,
        testCase.baseRef ?? repository.baseRef,
      );
      expect(result.status).not.toBe(127);
      expect(result.status).not.toBe(0);
    } finally {
      rmSync(repository.path, { recursive: true, force: true });
    }
  });
});

describe("ci-affected-tests.sh run under a GIT_DIR from a git hook", () => {
  it("leaves the repository named by GIT_DIR unchanged", () => {
    const disposablePath = mkdtempSync(
      join(tmpdir(), "ci-affected-tests-hook-"),
    );
    const gitDirectory = join(disposablePath, ".git");
    const headOf = (cwd: string) => runGit(cwd, ["rev-parse", "HEAD"]);
    const previousGitDir = process.env.GIT_DIR;
    try {
      runGit(disposablePath, ["init", "--quiet", "-b", "main"]);
      runGit(disposablePath, ["config", "user.name", "Disposable Owner"]);
      runGit(disposablePath, ["config", "user.email", "owner@example.test"]);
      writeFileSync(join(disposablePath, "owned.txt"), "owned\n");
      runGit(disposablePath, ["add", "owned.txt"]);
      runGit(disposablePath, ["commit", "--quiet", "-m", "owned"]);
      const configBefore = readFileSync(join(gitDirectory, "config"), "utf8");
      const headBefore = headOf(disposablePath);

      process.env.GIT_DIR = gitDirectory;
      let result: ReturnType<typeof runScript> | undefined;
      try {
        const base = createBaseRepository();
        const repository = createRepository(["src/feature.ts"]);
        try {
          result = runScript(repository, "unit");
        } finally {
          rmSync(repository.path, { recursive: true, force: true });
          rmSync(base.path, { recursive: true, force: true });
        }
      } finally {
        if (previousGitDir === undefined) {
          delete process.env.GIT_DIR;
        } else {
          process.env.GIT_DIR = previousGitDir;
        }
      }

      expect(readFileSync(join(gitDirectory, "config"), "utf8")).toBe(
        configBefore,
      );
      expect(headOf(disposablePath)).toBe(headBefore);
      expect(result?.status).toBe(0);
      expect(result?.stdout).toBe("affected\n");
    } finally {
      if (previousGitDir === undefined) {
        delete process.env.GIT_DIR;
      } else {
        process.env.GIT_DIR = previousGitDir;
      }
      rmSync(disposablePath, { recursive: true, force: true });
    }
  });
});
