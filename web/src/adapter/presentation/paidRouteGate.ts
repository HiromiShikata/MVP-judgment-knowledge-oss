export const paidRouteDecision = (
  enabled: boolean | null,
): "wait" | "open" | "login" => {
  if (enabled === null) return "wait";
  return enabled ? "open" : "login";
};
