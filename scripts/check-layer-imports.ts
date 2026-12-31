import { glob, readFile } from "node:fs/promises";

const files = await Array.fromAsync(glob("src/domain/**/*.ts"));
const violations: string[] = [];
for (const file of files) {
  const source = await readFile(file, "utf8");
  if (
    /from ["'][^"']*adapter["']/.test(source) ||
    /from ["'][^"']*(hono|cloudflare)["']/.test(source)
  )
    violations.push(file);
}
if (violations.length > 0)
  throw new Error(`Layer import violations: ${violations.join(", ")}`);
