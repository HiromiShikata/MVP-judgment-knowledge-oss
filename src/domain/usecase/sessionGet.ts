import type { AppDependencies } from "./adapter-interface/ports.js";
import { authenticate } from "./sessionAuth.js";
import { sessionView } from "./sessionCreate.js";
export const sessionGet = async (
  dependencies: AppDependencies,
  token: string,
) => {
  const auth = await authenticate(dependencies, token);
  return sessionView(dependencies, auth, auth.session.tenantId);
};
