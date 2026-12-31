import type { AppDependencies } from "./adapter-interface/ports.js";

export const googleLoginAvailabilityGet = (
  dependencies: AppDependencies,
): { configured: boolean } => ({
  configured: dependencies.googleLogin !== null,
});
