export type User = {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  status: "invited" | "active";
  tenantId: string | null;
  roleIds: string[];
  organizationIds: string[];
  viewableOrganizationIds: string[];
};
