import type { FeatureFlagRepository } from "../../domain/usecase/adapter-interface/repository/FeatureFlagRepository.js";
import type { D1DatabaseLike } from "./D1JudgmentCaseRepository.js";

export class D1FeatureFlagRepository implements FeatureFlagRepository {
  constructor(private readonly database: D1DatabaseLike) {}

  async isEnabled(name: string): Promise<boolean> {
    const row = await this.database
      .prepare("SELECT enabled FROM feature_flag WHERE name = ?")
      .bind(name)
      .first<{ enabled: number }>();
    return row?.enabled === 1;
  }
}
