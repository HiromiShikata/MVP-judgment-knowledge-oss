export const toSqlLiteral = (
  value: string | number | boolean | null,
): string => {
  if (value === null) return "NULL";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("SQL numbers must be finite");
    return String(value);
  }
  if (typeof value === "boolean") return value ? "1" : "0";
  if (value.includes("\0")) throw new Error("SQL strings must not contain NUL");
  return `'${value.replaceAll("'", "''")}'`;
};
