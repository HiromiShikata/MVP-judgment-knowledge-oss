import {
  ConflictError,
  TooManyAttemptsError,
  UnauthorizedError,
  UnavailableError,
} from "../../entity/DomainError.js";
import type { UserTotpFactor } from "../../entity/UserTotpFactor.js";
import {
  decodeBase32,
  encodeBase32,
  matchTotpTimeStep,
} from "../../totp/totp.js";
import type { AppDependencies } from "../adapter-interface/ports.js";
import { hashSessionToken } from "../sessionAuth.js";

const maximumFailedAttempts = 5;
const lockDurationMilliseconds = 15 * 60 * 1000;
const recoveryCodeCount = 10;
const recoveryCodeLength = 8;
const recoveryCodeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const normalizeTotpCode = (code: string): string =>
  code.replace(/[\s-]/g, "").toUpperCase();

const requireSecretCipher = (dependencies: AppDependencies) => {
  if (!dependencies.secretCipher) throw new UnavailableError();
  return dependencies.secretCipher;
};

export const decryptTotpSecret = async (
  dependencies: AppDependencies,
  factor: UserTotpFactor,
): Promise<Uint8Array> =>
  decodeBase32(
    await requireSecretCipher(dependencies).decrypt(factor.encryptedSecret),
  );

export const encryptTotpSecret = async (
  dependencies: AppDependencies,
  secret: Uint8Array,
): Promise<string> =>
  requireSecretCipher(dependencies).encrypt(encodeBase32(secret));

const updateFactorCounters = async (
  dependencies: AppDependencies,
  userId: string,
  change: (factor: UserTotpFactor, now: Date) => void,
): Promise<void> => {
  const latest =
    await dependencies.userTotpFactorRepository.findUserTotpFactor(userId);
  if (!latest) throw new UnauthorizedError();
  change(latest, dependencies.clock.now());
  await dependencies.userTotpFactorRepository.saveUserTotpFactor(latest);
};

export const recordTotpFailure = (
  dependencies: AppDependencies,
  userId: string,
) =>
  updateFactorCounters(dependencies, userId, (factor, now) => {
    factor.failedAttemptCount += 1;
    if (factor.failedAttemptCount >= maximumFailedAttempts) {
      factor.failedAttemptCount = 0;
      factor.lockedUntil = new Date(now.getTime() + lockDurationMilliseconds);
    }
  });

const resetFailures = (dependencies: AppDependencies, userId: string) =>
  updateFactorCounters(dependencies, userId, (factor) => {
    factor.failedAttemptCount = 0;
    factor.lockedUntil = null;
  });

export const isTotpFactorLocked = (
  dependencies: AppDependencies,
  factor: UserTotpFactor,
): boolean =>
  factor.lockedUntil !== null &&
  factor.lockedUntil.getTime() > dependencies.clock.now().getTime();

export const verifyTotpFactorCode = async (
  dependencies: AppDependencies,
  input: { factor: UserTotpFactor; code: string },
): Promise<void> => {
  if (isTotpFactorLocked(dependencies, input.factor))
    throw new TooManyAttemptsError();
  const code = normalizeTotpCode(input.code);
  const repository = dependencies.userTotpFactorRepository;
  const userId = input.factor.userId;
  let accepted = false;
  if (/^[0-9]{6}$/.test(code)) {
    const timeStep = await matchTotpTimeStep({
      secret: await decryptTotpSecret(dependencies, input.factor),
      epochMillis: dependencies.clock.now().getTime(),
      code,
    });
    accepted =
      timeStep !== null &&
      (await repository.acceptTotpTimeStep(userId, timeStep));
  } else if (
    new RegExp(`^[${recoveryCodeAlphabet}]{${recoveryCodeLength}}$`).test(code)
  ) {
    accepted = await repository.consumeRecoveryCodeHash(
      userId,
      await hashSessionToken(code),
    );
  }
  if (!accepted) {
    await recordTotpFailure(dependencies, userId);
    throw new UnauthorizedError();
  }
  if (input.factor.failedAttemptCount > 0 || input.factor.lockedUntil !== null)
    await resetFailures(dependencies, userId);
};

export const generateRecoveryCodes = (): string[] =>
  Array.from({ length: recoveryCodeCount }, () => {
    const bytes = crypto.getRandomValues(new Uint8Array(recoveryCodeLength));
    const characters = Array.from(
      bytes,
      (byte) => recoveryCodeAlphabet[byte % recoveryCodeAlphabet.length],
    ).join("");
    return `${characters.slice(0, 4)}-${characters.slice(4)}`;
  });

export const hashRecoveryCodes = (codes: string[]): Promise<string[]> =>
  Promise.all(codes.map((code) => hashSessionToken(normalizeTotpCode(code))));

export const newTotpSecret = (): Uint8Array =>
  crypto.getRandomValues(new Uint8Array(20));

export const assertNotEnrolled = (factor: UserTotpFactor | null): void => {
  if (factor?.confirmedAt) throw new ConflictError();
};
