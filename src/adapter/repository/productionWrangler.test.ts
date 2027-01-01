import { describe, expect, it } from "vitest";
import { renderProductionWranglerToml } from "../../../scripts/render-production-wrangler.js";

const source = 'database_id = "local-development"\n\n[vars]\n';
const env = {
  PRODUCTION_D1_DATABASE_ID: "database",
  PAID_SAAS_ENABLED: "false",
  CONSULTATION_MATCHER: "workers-ai",
};

describe("Workers AI production configuration", () => {
  it("includes the binding and defaults", () => {
    const result = renderProductionWranglerToml(source, env);
    expect(result).toContain('[ai]\nbinding = "AI"');
    expect(result).toContain('AI_DAILY_CONSULTATION_LIMIT = "100"');
    expect(result).toContain('AI_DAILY_EXTRACTION_LIMIT = "20"');
    expect(
      renderProductionWranglerToml(source, {
        ...env,
        CONSULTATION_MATCHER: "",
      }),
    ).not.toContain("[ai]");
  });
  it.each(["AI_DAILY_CONSULTATION_LIMIT", "AI_DAILY_EXTRACTION_LIMIT"])(
    "validates %s",
    (name) => {
      expect(
        renderProductionWranglerToml(source, { ...env, [name]: "7" }),
      ).toContain(`${name} = "7"`);
      for (const value of ["", "0", "-1", "1.5", "abc"]) {
        expect(() =>
          renderProductionWranglerToml(source, { ...env, [name]: value }),
        ).toThrow(name);
      }
    },
  );
});
