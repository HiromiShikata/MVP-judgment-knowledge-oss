import type { User } from "../../domain/entity/User.js";
import type { RepositoryPage } from "../../domain/usecase/adapter-interface/repository/RepositoryTypes.js";
import type { UserRepository } from "../../domain/usecase/adapter-interface/repository/UserRepository.js";

export class InMemoryUserRepository implements UserRepository {
  private readonly users: User[];

  constructor(users: User[] = []) {
    this.users = users;
  }

  async findUserById(
    tenantId: string | null,
    id: string,
  ): Promise<User | null> {
    return (
      this.users.find((user) => user.id === id && user.tenantId === tenantId) ??
      null
    );
  }

  async findUserByEmail(email: string): Promise<User | null> {
    return this.users.find((user) => user.email === email) ?? null;
  }

  async findUserByIdInAnyTenant(id: string): Promise<User | null> {
    return this.users.find((user) => user.id === id) ?? null;
  }

  async countUsersByRole(tenantId: string, roleId: string): Promise<number> {
    return this.users.filter(
      (user) => user.tenantId === tenantId && user.roleIds.includes(roleId),
    ).length;
  }

  async listUsers(
    tenantId: string,
    query: string,
    limit: number,
    offset: number,
  ): Promise<RepositoryPage<User>> {
    const items = this.users.filter(
      (user) =>
        user.tenantId === tenantId && (!query || user.email.includes(query)),
    );
    return { items: items.slice(offset, offset + limit), total: items.length };
  }

  async saveUser(user: User): Promise<void> {
    if (
      this.users.some(
        (item) => item.id === user.id || item.email === user.email,
      )
    )
      throw new Error("User already exists");
    this.users.push(user);
  }

  async saveUserWithinLimit(user: User, userLimit: number): Promise<boolean> {
    const count = this.users.filter(
      (item) => item.tenantId === user.tenantId,
    ).length;
    if (count >= userLimit) return false;
    await this.saveUser(user);
    return true;
  }

  async updateUser(user: User): Promise<void> {
    const index = this.users.findIndex((item) => item.id === user.id);
    if (index < 0) throw new Error("User not found");
    this.users[index] = user;
  }

  async deleteUser(user: User): Promise<void> {
    const index = this.users.findIndex((item) => item.id === user.id);
    if (index >= 0) this.users.splice(index, 1);
  }
}
