import { describe, expect, it } from "vitest";
import { Pbkdf2PasswordHasher } from "../security/Pbkdf2PasswordHasher.js";
import {
  createD1Dependencies,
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
});
