import type { PasswordHasher } from "../../domain/usecase/adapter-interface/PasswordHasher.js";

const prefix = "in-memory:";

export class InMemoryPasswordHasher implements PasswordHasher {
  async hash(password: string): Promise<string> {
    return `${prefix}${password}`;
  }

  async verify(password: string, encoded: string): Promise<boolean> {
    return encoded === `${prefix}${password}`;
  }
}
