import type { SecretCipher } from "../../domain/usecase/adapter-interface/paidSaasPorts.js";

const PREFIX = "in-memory:";

export class InMemorySecretCipher implements SecretCipher {
  async encrypt(plainText: string): Promise<string> {
    return `${PREFIX}${plainText}`;
  }

  async decrypt(cipherText: string): Promise<string> {
    if (!cipherText.startsWith(PREFIX))
      throw new Error("Cipher text is malformed");
    return cipherText.slice(PREFIX.length);
  }
}
