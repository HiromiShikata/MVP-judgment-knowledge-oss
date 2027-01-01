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
  it("uses the PBKDF2 password hasher when no hasher is supplied", () => {
    expect(createD1Dependencies(env).passwordHasher).toBeInstanceOf(
      Pbkdf2PasswordHasher,
    );
  });

  it("passes CONTACT_EMAIL as the contact address without the surrounding spaces", () => {
    expect(
      createD1Dependencies({ ...env, CONTACT_EMAIL: " support@example.test " })
        .contactEmail,
    ).toBe("support@example.test");
  });

  it("passes no contact address when CONTACT_EMAIL is blank or missing", () => {
    expect(
      createD1Dependencies({ ...env, CONTACT_EMAIL: "  " }).contactEmail,
    ).toBeNull();
    expect(createD1Dependencies(env).contactEmail).toBeNull();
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
