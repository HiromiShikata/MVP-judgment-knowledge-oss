import type { PermissionCode } from "./Permission.js";

export type Role = {
  id: string;
  name: string;
  kind: "superAdmin" | "owner" | "custom";
  permissions: PermissionCode[];
  tenantId: string | null;
};
