import { BadRequestError } from "../entity/DomainError.js";
import type { AppDependencies } from "./adapter-interface/ports.js";
import { authenticate } from "./sessionAuth.js";
import { sessionView } from "./sessionCreate.js";
export const meUpdate = async (
  dependencies: AppDependencies,
  token: string,
  name: string,
) => {
  const auth = await authenticate(dependencies, token);
  if (!name) throw new BadRequestError();
  auth.user.name = name;
  await dependencies.userRepository.updateUser(auth.user);
  return sessionView(dependencies, auth, auth.session.tenantId);
};
