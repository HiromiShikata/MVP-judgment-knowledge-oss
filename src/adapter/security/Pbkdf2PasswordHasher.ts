import type { PasswordHasher } from "../../domain/usecase/adapter-interface/PasswordHasher.js";

export const PBKDF2_ITERATIONS = 100000;

const encoder = new TextEncoder();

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
): Promise<Uint8Array> => {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    key,
    256,
  );
  return new Uint8Array(bits);
};

export class Pbkdf2PasswordHasher implements PasswordHasher {
  async hash(password: string): Promise<string> {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const bits = await derive(password, salt);
    return `${Buffer.from(salt).toString("base64")}.${Buffer.from(bits).toString("base64")}`;
  }

  async verify(password: string, encoded: string): Promise<boolean> {
    const [saltText, hashText] = encoded.split(".");
    if (!saltText || !hashText) return false;
    const salt = new Uint8Array(Buffer.from(saltText, "base64"));
    const bits = await derive(password, salt);
    return timingSafeEqualBytes(
      bits,
      Uint8Array.from(Buffer.from(hashText, "base64")),
    );
  }
}
