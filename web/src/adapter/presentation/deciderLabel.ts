export type DeciderNames = { name: string; organizationName: string }[];

export const deciderLabel = (deciders: DeciderNames): string =>
  deciders.every((decider) => decider.name === decider.organizationName)
    ? "組織"
    : "決めた人";
