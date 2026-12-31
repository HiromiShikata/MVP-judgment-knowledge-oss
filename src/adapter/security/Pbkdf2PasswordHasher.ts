import type { PasswordHasher } from "../../domain/usecase/adapter-interface/PasswordHasher.js";

export const PBKDF2_ITERATIONS = 100000;

const encoder = new TextEncoder();

const encodeBase64 = (bytes: Uint8Array): string => {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};

const decodeBase64 = (text: string): Uint8Array<ArrayBuffer> => {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1)
    bytes[index] = binary.charCodeAt(index);
  return bytes;
};

export const timingSafeEqualBytes = (
  left: Uint8Array,
  right: Uint8Array,
): boolean => {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1)
    difference |= left[index] ^ right[index];
  return difference === 0;
};

const derive = async (
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<Uint8Array> => {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    key,
    256,
  );
  return new Uint8Array(bits);
};

export class Pbkdf2PasswordHasher implements PasswordHasher {
  constructor(private readonly iterations = PBKDF2_ITERATIONS) {}

  async hash(password: string): Promise<string> {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const bits = await derive(password, salt, this.iterations);
    return `${encodeBase64(salt)}.${encodeBase64(bits)}`;
  }

  async verify(password: string, encoded: string): Promise<boolean> {
    const [saltText, hashText] = encoded.split(".");
    if (!saltText || !hashText) return false;
    const salt = decodeBase64(saltText);
    const bits = await derive(password, salt, this.iterations);
    return timingSafeEqualBytes(bits, decodeBase64(hashText));
  }
}
