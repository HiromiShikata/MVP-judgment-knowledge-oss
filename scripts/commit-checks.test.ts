import { describe, expect, it } from "vitest";
import { commitCheckProblems } from "./commit-checks.js";

const run = (
  id: number,
  name: string,
  status: string,
  conclusion: string | null,
) => ({ id, name, status, conclusion });

describe("commitCheckProblems", () => {
  it("accepts completed checks with successful conclusions", () => {
    expect(
      commitCheckProblems(
        [
          run(1, "unit", "completed", "success"),
          run(2, "lint", "completed", "success"),
        ],
        [],
      ),
    ).toEqual([]);
  });

  it("reports a failed check by name", () => {
    const problems = commitCheckProblems(
      [run(1, "unit", "completed", "failure")],
      [],
    );

    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("unit");
  });

  it("reports a check that is still in progress", () => {
    const problems = commitCheckProblems(
      [run(1, "unit", "in_progress", null)],
      [],
    );

    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("unit");
  });

  it("reports when ignoring checks leaves no checks to verify", () => {
    const problems = commitCheckProblems(
      [run(1, "ignored", "completed", "success")],
      ["ignored"],
    );

    expect(problems).toHaveLength(1);
  });

  it("ignores a named check even when it is in progress", () => {
    expect(
      commitCheckProblems(
        [
          run(1, "ignored", "in_progress", null),
          run(2, "ci", "completed", "success"),
        ],
        ["ignored"],
      ),
    ).toEqual([]);
  });

  it.each(["neutral", "skipped"])(
    "reports a %s conclusion",
    (conclusion) => {
      const problems = commitCheckProblems(
        [run(1, "unit", "completed", conclusion)],
        [],
      );

      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain("unit");
    },
  );

  it("uses the newer successful run when an older run failed", () => {
    expect(
      commitCheckProblems(
        [
          run(1, "unit", "completed", "failure"),
          run(2, "unit", "completed", "success"),
        ],
        [],
      ),
    ).toEqual([]);
  });

  it("uses the newest run when the newer run failed", () => {
    const problems = commitCheckProblems(
      [
        run(1, "unit", "completed", "success"),
        run(2, "unit", "completed", "failure"),
      ],
      [],
    );

    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("unit");
  });
});
