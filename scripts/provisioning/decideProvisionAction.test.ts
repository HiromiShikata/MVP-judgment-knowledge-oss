import { describe, expect, it } from "vitest";
import type { ExistingState } from "./decideProvisionAction";
import { decideProvisionAction } from "./decideProvisionAction";

const expectedJudgmentCaseCount = 24;
const completeState: ExistingState = {
  tenantRows: 1,
  userRows: 3,
  judgmentCaseRows: 24,
  matchesExpectedTenant: true,
  matchesExpectedSuperAdmin: true,
  matchesExpectedOwner: true,
  matchesExpectedMember: true,
  judgmentCaseCount: expectedJudgmentCaseCount,
};

describe("decideProvisionAction", () => {
  it.each([
    {
      name: "fresh database",
      state: {
        tenantRows: 0,
        userRows: 0,
        judgmentCaseRows: 0,
        matchesExpectedTenant: false,
        matchesExpectedSuperAdmin: false,
        matchesExpectedOwner: false,
        matchesExpectedMember: false,
        judgmentCaseCount: 0,
      },
      expected: { kind: "provision" },
    },
    { name: "same state", state: completeState, expected: { kind: "noop" } },
    {
      name: "partial state",
      state: { ...completeState, matchesExpectedMember: false },
      expected: { kind: "stop", reason: "matchesExpectedMember" },
    },
    {
      name: "foreign data",
      state: { ...completeState, matchesExpectedTenant: false },
      expected: { kind: "stop", reason: "matchesExpectedTenant" },
    },
    {
      name: "wrong judgment count",
      state: { ...completeState, judgmentCaseCount: 23 },
      expected: { kind: "stop", reason: "judgmentCaseCount" },
    },
  ])("returns the safe action for $name", ({ state, expected }) => {
    const action = decideProvisionAction(state, expectedJudgmentCaseCount);
    expect(action.kind).toBe(expected.kind);
    if (expected.kind === "stop") {
      expect(action).toEqual({
        kind: "stop",
        reason: expect.stringContaining(expected.reason),
      });
    }
  });
});
