export type DeciderNames = { name: string; organizationName: string }[];

// The label of the deciders row: 組織 when every decider is shown only by an
// organization name, 決めた人 when at least one decider is a person.
export const deciderLabel = (deciders: DeciderNames): string =>
  deciders.every((decider) => decider.name === decider.organizationName)
    ? "組織"
    : "決めた人";
