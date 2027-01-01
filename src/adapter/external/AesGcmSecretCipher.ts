import type { SecretCipher } from "../../domain/usecase/adapter-interface/paidSaasPorts.js";

const IV_BYTES = 12;

const toBase64 = (bytes: Uint8Array): string => {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};

const fromBase64 = (value: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(value), (character) => character.charCodeAt(0));

export const decodeSecretEncryptionKey = (
  base64Key: string,
): Uint8Array<ArrayBuffer> => {
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = fromBase64(base64Key);
  } catch {
    throw new Error("SECRET_ENCRYPTION_KEY must be base64 of 32 bytes");
  }
  if (bytes.length !== 32)
    throw new Error("SECRET_ENCRYPTION_KEY must be base64 of 32 bytes");
  return bytes;
};

export class AesGcmSecretCipher implements SecretCipher {
  private readonly keyPromise: Promise<CryptoKey>;

  constructor(base64Key: string) {
    this.keyPromise = crypto.subtle.importKey(
      "raw",
      decodeSecretEncryptionKey(base64Key),
      "AES-GCM",
      false,
      ["encrypt", "decrypt"],
    );
  }

  async encrypt(plainText: string): Promise<string> {
    const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
    const cipherBytes = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      await this.keyPromise,
      new TextEncoder().encode(plainText),
    );
    return `${toBase64(iv)}.${toBase64(new Uint8Array(cipherBytes))}`;
  }

  async decrypt(cipherText: string): Promise<string> {
    const [ivPart, cipherPart, ...rest] = cipherText.split(".");
    if (ivPart === undefined || cipherPart === undefined || rest.length > 0)
      throw new Error("Cipher text is malformed");
    const plainBytes = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(ivPart) },
      await this.keyPromise,
      fromBase64(cipherPart),
    );
    return new TextDecoder().decode(plainBytes);
  }
}
