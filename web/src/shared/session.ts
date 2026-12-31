export type Session = {
  user: { name: string };
  tenant: { id: string; name: string } | null;
  isSuperAdmin: boolean;
  permissions: string[];
  tenants: { id: string; name: string }[];
};
