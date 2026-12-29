import { BadRequestError, UnavailableError } from "../../entity/DomainError.js";
import type { AppDependencies } from "../adapter-interface/ports.js";
import { hashSessionToken } from "../sessionAuth.js";

const signupRequestLifetimeMilliseconds = 24 * 60 * 60 * 1000;

export const signupRequestCreate = async (
  dependencies: AppDependencies,
  input: { email: string },
): Promise<void> => {
  if (!input.email.includes("@")) throw new BadRequestError();
  if (dependencies.mail === null) throw new UnavailableError();
  const now = dependencies.clock.now();
  const registered =
    (await dependencies.userRepository.findUserByEmail(input.email)) !== null;
  const token = dependencies.tokenGenerator.generate();
  await dependencies.signupRequestRepository.saveSignupRequest({
    id: `signup-request-${crypto.randomUUID()}`,
    email: input.email,
    tokenHash: await hashSessionToken(token),
    expiresAt: new Date(now.getTime() + signupRequestLifetimeMilliseconds),
    consumedAt: null,
  });
  await dependencies.mail.send(
    registered
      ? {
          to: input.email,
          subject: `${dependencies.paidSaas.productName}へのログイン`,
          text: `このメールアドレスは登録済みです。ログインはこちらから行えます。\n${dependencies.paidSaas.appBaseUrl}/login\n`,
        }
      : {
          to: input.email,
          subject: `${dependencies.paidSaas.productName}への新規登録`,
          text: `次のリンクを 24 時間以内に開き、登録を続けてください。リンクは 1 回だけ使えます。\n${dependencies.paidSaas.appBaseUrl}/signup/verify?token=${token}\n`,
        },
  );
};
