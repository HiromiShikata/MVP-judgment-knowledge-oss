export interface FeatureFlagRepository {
  isEnabled(name: string): Promise<boolean>;
}
