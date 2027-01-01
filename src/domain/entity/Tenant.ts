export type Tenant = {
  id: string;
  name: string;
  loginMethods: ("google" | "password")[];
  allowedEmailDomain: string | null;
  totpRequired: boolean;
};
