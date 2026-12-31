export type LineChartModel = {
  xAxisName: string;
  xLabels: string[];
  yAxisName: string;
  yTicks: number[];
  series: { name: string; values: number[] }[];
};

export const buildLineChartModel = (rows: string[][]): LineChartModel => {
  const headers = rows[0] ?? [];
  const dataRows = rows.slice(1);
  const series = headers
    .slice(1)
    .map((name, columnIndex) => {
      const values = dataRows.map((row) => row[columnIndex + 1]);
      if (
        values.some(
          (value) =>
            value === undefined ||
            value.trim() === "" ||
            !Number.isFinite(Number(value)),
        )
      ) {
        return null;
      }
      return { name, values: values.map((value) => Number(value)) };
    })
    .filter(
      (item): item is { name: string; values: number[] } => item !== null,
    );
  const units = series.map(
    (item) => item.name.match(/[（(]([^）)]+)[）)]$/)?.[1],
  );
  const yAxisName =
    units.length > 0 && units.every((unit) => unit && unit === units[0])
      ? `値（${units[0]}）`
      : "値";
  const maximum = Math.max(0, ...series.flatMap((item) => item.values));
  const step = maximum === 0 ? 1 : Math.ceil(maximum / 4);
  const yTicks = Array.from({ length: 5 }, (_, index) => index * step);
  return {
    xAxisName: headers[0] ?? "",
    xLabels: dataRows.map((row) => row[0] ?? ""),
    yAxisName,
    yTicks,
    series,
  };
};
