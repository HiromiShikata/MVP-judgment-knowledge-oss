import type { TotpEnrollment } from "../../domain/accountSecurity";

const jsonRequest = (method: string, body: unknown) => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

export async function requestPasswordReset(email: string): Promise<void> {
  await fetch(
    "/api/public/password-reset-requests",
    jsonRequest("POST", { email }),
  );
}

export async function confirmPasswordReset(
  token: string,
  password: string,
): Promise<boolean> {
  const response = await fetch(
    "/api/public/password-resets",
    jsonRequest("POST", { token, password }),
  );
  return response.status === 204;
}

export async function verifySecondFactor(code: string): Promise<boolean> {
  const response = await fetch(
    "/api/session/totp",
    jsonRequest("POST", { code }),
  );
  return response.ok;
}

export async function startTotpEnrollment(): Promise<TotpEnrollment | null> {
  const response = await fetch("/api/me/totp", jsonRequest("POST", {}));
  return response.ok ? ((await response.json()) as TotpEnrollment) : null;
}

export async function confirmTotpEnrollment(
  code: string,
): Promise<string[] | null> {
  const response = await fetch(
    "/api/me/totp/confirm",
    jsonRequest("POST", { code }),
  );
  if (!response.ok) return null;
  const body = (await response.json()) as { recoveryCodes: string[] };
  return body.recoveryCodes;
}

export async function disableTotp(
  password: string,
): Promise<"disabled" | "refused" | "failed"> {
  const response = await fetch(
    "/api/me/totp",
    jsonRequest("DELETE", { password }),
  );
  if (response.status === 204) return "disabled";
  if (response.status === 409) return "refused";
  return "failed";
}
