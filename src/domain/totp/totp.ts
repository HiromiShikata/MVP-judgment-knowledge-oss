const base32Alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const stepSeconds = 30;
const acceptedStepDrift = 1;

export const encodeBase32 = (bytes: Uint8Array): string => {
  let bits = 0;
  let value = 0;
  let text = "";
  for (const byte of bytes) {
    value = ((value << 8) | byte) & 0xffff;
    bits += 8;
    while (bits >= 5) {
      text += base32Alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) text += base32Alphabet[(value << (5 - bits)) & 31];
  return text;
};

export const decodeBase32 = (text: string): Uint8Array => {
  const bytes: number[] = [];
  let bits = 0;
  let value = 0;
  for (const char of text.replace(/=+$/, "").toUpperCase()) {
    const index = base32Alphabet.indexOf(char);
    if (index < 0) throw new Error("Invalid base32 character");
    value = ((value << 5) | index) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Uint8Array.from(bytes);
};

export const timeStepOf = (epochMillis: number): number =>
  Math.floor(epochMillis / 1000 / stepSeconds);

export const generateTotpCode = async (input: {
  secret: Uint8Array;
  timeStep: number;
  digits: number;
}): Promise<string> => {
  const counter = new DataView(new ArrayBuffer(8));
  counter.setUint32(0, Math.floor(input.timeStep / 2 ** 32));
  counter.setUint32(4, input.timeStep % 2 ** 32);
  const key = await crypto.subtle.importKey(
    "raw",
    Uint8Array.from(input.secret),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const mac = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, counter.buffer),
  );
  const offset = mac[mac.length - 1] & 0x0f;
  const binary =
    ((mac[offset] & 0x7f) << 24) |
    (mac[offset + 1] << 16) |
    (mac[offset + 2] << 8) |
    mac[offset + 3];
  return (binary % 10 ** input.digits).toString().padStart(input.digits, "0");
};

export const matchTotpTimeStep = async (input: {
  secret: Uint8Array;
  epochMillis: number;
  code: string;
}): Promise<number | null> => {
  const current = timeStepOf(input.epochMillis);
  for (let drift = -acceptedStepDrift; drift <= acceptedStepDrift; drift++) {
    const timeStep = current + drift;
    const expected = await generateTotpCode({
      secret: input.secret,
      timeStep,
      digits: 6,
    });
    if (expected === input.code) return timeStep;
  }
  return null;
};

export const totpOtpauthUrl = (input: {
  issuer: string;
  accountName: string;
  secretBase32: string;
}): string => {
  const label = encodeURIComponent(`${input.issuer}:${input.accountName}`);
  const issuer = encodeURIComponent(input.issuer);
  return `otpauth://totp/${label}?secret=${input.secretBase32}&issuer=${issuer}&algorithm=SHA1&digits=6&period=${stepSeconds}`;
};
