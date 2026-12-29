import { type ApiFailure, paymentRequiredStatus } from "./apiFailure";

export type FormResult =
  { kind: "text"; text: string } | { kind: "failure"; failure: ApiFailure };

export const textResult = (text: string): FormResult => ({
  kind: "text",
  text,
});

export const responseResult = (
  response: { status: number; message: string },
  text: string = response.message,
): FormResult =>
  response.status === paymentRequiredStatus
    ? {
        kind: "failure",
        failure: { status: response.status, message: response.message },
      }
    : textResult(text);
