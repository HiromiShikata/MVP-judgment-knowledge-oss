import type { AppDependencies } from "./adapter-interface/ports.js";
import { hashSessionToken } from "./sessionAuth.js";
export const sessionDelete = async (
  dependencies: AppDependencies,
  token: string,
): Promise<void> => {
  if (token)
    await dependencies.sessionRepository.deleteSession(
      await hashSessionToken(token),
    );
};
