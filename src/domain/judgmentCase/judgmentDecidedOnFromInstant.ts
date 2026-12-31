export const judgmentDecidedOnFromInstant = (instant: Date): string => {
  const jstInstant = new Date(instant.getTime() + 9 * 60 * 60 * 1000);
  return [
    jstInstant.getUTCFullYear(),
    String(jstInstant.getUTCMonth() + 1).padStart(2, "0"),
    String(jstInstant.getUTCDate()).padStart(2, "0"),
  ].join("-");
};
