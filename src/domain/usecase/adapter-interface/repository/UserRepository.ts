import type { User } from "../../../entity/User.js";
import type { RepositoryPage } from "./RepositoryTypes.js";

export interface UserRepository {
  findUserById(tenantId: string | null, id: string): Promise<User | null>;
  findUserByEmail(email: string): Promise<User | null>;
  findUserByIdInAnyTenant(id: string): Promise<User | null>;
  countUsersByRole(tenantId: string, roleId: string): Promise<number>;
  listUsers(
    tenantId: string,
    query: string,
    limit: number,
    offset: number,
  ): Promise<RepositoryPage<User>>;
  saveUser(user: User): Promise<void>;
  saveUserWithinLimit(user: User, userLimit: number): Promise<boolean>;
  updateUser(user: User): Promise<void>;
  deleteUser(user: User): Promise<void>;
}
