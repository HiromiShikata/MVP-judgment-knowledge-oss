export type SsoConnection = {
  issuer: string | null;
  clientId: string | null;
  enabled: boolean;
  hasClientSecret: boolean;
  callbackUrl: string;
};

export type SsoConnectionInput = {
  issuer: string;
  clientId: string;
  clientSecret: string;
  enabled: boolean;
};
