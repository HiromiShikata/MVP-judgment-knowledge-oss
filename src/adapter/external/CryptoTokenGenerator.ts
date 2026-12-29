import type { TokenGenerator } from "../../domain/usecase/adapter-interface/paidSaasPorts.js";

export class CryptoTokenGenerator implements TokenGenerator {
  generate(): string {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary)
      .replace(/\+/gu, "-")
      .replace(/\//gu, "_")
      .replace(/=+$/u, "");
  }
}
