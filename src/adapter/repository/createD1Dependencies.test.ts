import { describe, expect, it, vi } from "vitest";
import { Pbkdf2PasswordHasher } from "../security/Pbkdf2PasswordHasher.js";
import {
  createD1Dependencies,
  defaultAiDailyConsultationLimit,
  defaultAiDailyExtractionLimit,
  type WorkerEnv,
} from "./createD1Dependencies.js";

const env: WorkerEnv = {
  DB: {} as WorkerEnv["DB"],
  DOCUMENTS: {} as WorkerEnv["DOCUMENTS"],
};

describe("createD1Dependencies", () => {
  it.each([
    { matcher: "workers-ai", ai: { run: vi.fn(), toMarkdown: vi.fn() } },
    { matcher: "bogus", expectedError: "bogus" },
    { matcher: "none" },
    { matcher: "anthropic", apiKey: "test-anthropic-key" },
    { matcher: undefined },
  ])(
    "$matcher consultation matcher is handled explicitly",
    ({ matcher, apiKey, ai, expectedError }) => {
      const matcherEnv: WorkerEnv = {
        ...env,
        CONSULTATION_MATCHER: matcher,
        ...(ai ? { AI: ai } : {}),
        ...(apiKey ? { ANTHROPIC_API_KEY: apiKey } : {}),
      };

      if (expectedError) {
        expect(() => createD1Dependencies(matcherEnv)).toThrow(
          `unsupported CONSULTATION_MATCHER: ${expectedError}`,
        );
      } else if (matcher === "workers-ai") {
        const dependencies = createD1Dependencies(matcherEnv);
        expect(dependencies.consultationMatching).not.toBeNull();
        expect(dependencies.documentExtraction).not.toBeNull();
      } else {
        expect(() => createD1Dependencies(matcherEnv)).not.toThrow();
      }
    },
  );

  it("uses the PBKDF2 password hasher when no hasher is supplied", () => {
    expect(createD1Dependencies(env).passwordHasher).toBeInstanceOf(
      Pbkdf2PasswordHasher,
    );
  });

  it("uses default Workers AI daily limits when limits are absent", () => {
    const baseEnv = {
      ...env,
      CONSULTATION_MATCHER: "workers-ai" as const,
      AI: { run: vi.fn(), toMarkdown: vi.fn() },
    };
    const dependencies = createD1Dependencies(baseEnv);
    expect(dependencies.consultationMatching).not.toBeNull();
    expect(dependencies.documentExtraction).not.toBeNull();
    expect(defaultAiDailyConsultationLimit).toBe(100);
    expect(defaultAiDailyExtractionLimit).toBe(20);
  });

  it("validates the Workers AI binding and daily limits", () => {
    const baseEnv = {
      ...env,
      CONSULTATION_MATCHER: "workers-ai" as const,
      AI: { run: vi.fn(), toMarkdown: vi.fn() },
      AI_DAILY_CONSULTATION_LIMIT: "5",
      AI_DAILY_EXTRACTION_LIMIT: "7",
    };
    expect(createD1Dependencies(baseEnv).consultationMatching).toBeTruthy();
    expect(() => createD1Dependencies({ ...baseEnv, AI: undefined })).toThrow(
      "AI binding",
    );

    for (const variable of [
      "AI_DAILY_CONSULTATION_LIMIT",
      "AI_DAILY_EXTRACTION_LIMIT",
    ] as const) {
      for (const value of ["0", "abc", "-1", "1.5"]) {
        expect(() =>
          createD1Dependencies({ ...baseEnv, [variable]: value }),
        ).toThrow(variable);
      }
    }
  });
});
