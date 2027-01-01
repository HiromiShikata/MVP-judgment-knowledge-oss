import type { FeatureFlagRepository } from "../../domain/usecase/adapter-interface/repository/FeatureFlagRepository.js";

export class InMemoryFeatureFlagRepository implements FeatureFlagRepository {
  constructor(private readonly flags = new Map<string, boolean>()) {}

  async isEnabled(name: string): Promise<boolean> {
    return this.flags.get(name) === true;
  }
}
