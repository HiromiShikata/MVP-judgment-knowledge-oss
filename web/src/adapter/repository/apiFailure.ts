export const paymentRequiredStatus = 402;

export const paymentRequiredReason =
  "この組織の契約の支払いが確認できていないため、この操作はできません。";

export type ApiFailure = {
  status: number;
  message: string;
};

export const apiFailureMessage = (
  status: number,
  serverMessage: string | undefined,
  fallback: string,
): string => {
  if (status === paymentRequiredStatus) return paymentRequiredReason;
  return serverMessage ?? fallback;
};

export const paymentRequiredFailure = (
  failure: ApiFailure | null,
): ApiFailure | null =>
  failure?.status === paymentRequiredStatus ? failure : null;

export const readApiFailure = async (
  response: Response,
  fallback: string,
): Promise<ApiFailure> => {
  const body = (await response.json().catch(() => ({}))) as {
    error?: unknown;
  };
  return {
    status: response.status,
    message: apiFailureMessage(
      response.status,
      typeof body.error === "string" ? body.error : undefined,
      fallback,
    ),
  };
};
