export const d1Changes = (result: unknown): number => {
  if (typeof result !== "object" || result === null || !("meta" in result))
    return 0;
  const { meta } = result;
  if (typeof meta !== "object" || meta === null || !("changes" in meta))
    return 0;
  return typeof meta.changes === "number" ? meta.changes : 0;
};
