import { describe, expect, it } from "vitest";
import { buildLineChartModel } from "./chart.js";

describe("buildLineChartModel", () => {
  it("builds labelled axes, ticks, and unit-aware series from CSV rows", () => {
    const model = buildLineChartModel([
      ["週の開始日", "push のビルド時間(分)", "pull request のビルド時間(分)"],
      ["2026-11-02", "33.95", "18.75"],
      ["2026-11-09", "50.42", "34.07"],
    ]);
    expect(model).toMatchObject({
      xAxisName: "週の開始日",
      xLabels: ["2026-11-02", "2026-11-09"],
      yAxisName: "値（分）",
      series: [
        { name: "push のビルド時間(分)", values: [33.95, 50.42] },
        { name: "pull request のビルド時間(分)", values: [18.75, 34.07] },
      ],
    });
    expect(model.yTicks.length).toBeGreaterThanOrEqual(3);
    expect(model.yTicks[0]).toBe(0);
    expect(
      model.yTicks.every(
        (tick, index, ticks) => index === 0 || tick > ticks[index - 1],
      ),
    ).toBe(true);
    expect(model.yTicks.at(-1)).toBeGreaterThanOrEqual(50.42);
  });

  it("uses a generic y-axis label when series units differ", () => {
    const model = buildLineChartModel([
      [
        "週の開始日",
        "push のビルド時間(分)",
        "リリース状態",
        "pull request のビルド時間(秒)",
      ],
      ["2026-11-02", "33.95", "完了", "18.75"],
    ]);
    expect(model.yAxisName).toBe("値");
    expect(model.series).toEqual([
      { name: "push のビルド時間(分)", values: [33.95] },
      { name: "pull request のビルド時間(秒)", values: [18.75] },
    ]);
  });
});
