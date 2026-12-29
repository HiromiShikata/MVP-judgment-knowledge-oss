import { UnavailableError } from "../entity/DomainError.js";
import type { AppDependencies } from "./adapter-interface/ports.js";
export const googleLoginStart = (
  dependencies: AppDependencies,
  redirectUri: string,
) => {
  if (!dependencies.googleLogin) throw new UnavailableError();
  const state = crypto.randomUUID();
  return {
    state,
    location: dependencies.googleLogin.buildAuthorizationUrl({
      state,
      redirectUri,
    }),
  };
};
