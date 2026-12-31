export function requiredPermissionForPath(pathname: string): string | null {
  const permissions: Record<string, string> = {
    users: "manageUsers",
    roles: "manageUsers",
    organizations: "manageOrganizations",
    settings: "manageTenantSettings",
    tenants: "manageTenants",
    documents: "registerDocuments",
  };
  return permissions[pathname.split("/")[1]] ?? null;
}

export function hasPermission(
  permissions: readonly string[],
  required: string,
): boolean {
  return (
    permissions.includes(required) || permissions.includes("manageTenants")
  );
}

export function shouldLoadTenants(permissions: readonly string[]): boolean {
  return hasPermission(permissions, "manageTenants");
}

export function sessionGateState(
  hasSession: boolean,
  error: boolean,
): "waiting" | "error" | "ready" {
  if (error) return "error";
  return hasSession ? "ready" : "waiting";
}

export function canReadJudgmentCriteria(
  permissions: readonly string[],
): boolean {
  return hasPermission(permissions, "viewJudgmentCriteria");
}

export function ownTenantName(session: {
  tenant: { name: string } | null;
  tenants: readonly { id: string; name: string }[];
}): string | undefined {
  return session.tenant?.name;
}

export function ownerTenantNameForRow(
  session: Parameters<typeof ownTenantName>[0],
): string | undefined {
  return ownTenantName(session);
}

export function protectedPageState(
  session: { permissions: readonly string[] } | null | undefined,
  loading: boolean,
  status: number | null,
  required: string | null,
  error = false,
): "loading" | "redirect" | "denied" | "ready" | "error" {
  if (error) return "error";
  if (loading) return "loading";
  if (status === 401) return "redirect";
  if (!session) return "loading";
  if (required !== null && !hasPermission(session.permissions, required))
    return "denied";
  return "ready";
}
