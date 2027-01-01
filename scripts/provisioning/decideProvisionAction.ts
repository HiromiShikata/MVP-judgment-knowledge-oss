export type ExistingState = {
  tenantRows: number;
  userRows: number;
  judgmentCaseRows: number;
  matchesExpectedTenant: boolean;
  matchesExpectedSuperAdmin: boolean;
  matchesExpectedOwner: boolean;
  matchesExpectedMember: boolean;
  judgmentCaseCount: number;
};

export type ProvisionAction =
  { kind: "provision" } | { kind: "noop" } | { kind: "stop"; reason: string };

export const decideProvisionAction = (
  state: ExistingState,
  expectedJudgmentCaseCount: number,
): ProvisionAction => {
  if (
    state.tenantRows === 0 &&
    state.userRows === 0 &&
    state.judgmentCaseRows === 0
  )
    return { kind: "provision" };
  const mismatches = [
    ["tenantRows", state.tenantRows === 1],
    ["userRows", state.userRows === 3],
    ["judgmentCaseRows", state.judgmentCaseRows === expectedJudgmentCaseCount],
    ["matchesExpectedTenant", state.matchesExpectedTenant],
    ["matchesExpectedSuperAdmin", state.matchesExpectedSuperAdmin],
    ["matchesExpectedOwner", state.matchesExpectedOwner],
    ["matchesExpectedMember", state.matchesExpectedMember],
    [
      "judgmentCaseCount",
      state.judgmentCaseCount === expectedJudgmentCaseCount,
    ],
  ].filter((entry) => !entry[1]);
  if (mismatches.length === 0) return { kind: "noop" };
  return {
    kind: "stop",
    reason: `Existing data mismatch: ${mismatches[0]?.[0]}`,
  };
};
