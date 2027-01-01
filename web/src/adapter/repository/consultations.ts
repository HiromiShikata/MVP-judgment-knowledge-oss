import { redirectUnauthorized } from "./useApi";

export type ConsultationSubmitResult =
  | { kind: "saved"; id: string }
  | { kind: "failed"; status: number; message: string }
  | { kind: "unauthorized" };

export async function submitConsultation(
  body: FormData | string,
  failureMessage: (status: number, body: { error?: string }) => string,
): Promise<ConsultationSubmitResult> {
  try {
    const response = await globalThis.fetch("/api/consultations", {
      method: "POST",
      headers:
        body instanceof FormData
          ? undefined
          : { "content-type": "application/json" },
      body,
    });
    if (redirectUnauthorized(response.status)) return { kind: "unauthorized" };
    const result = (await response.json().catch(() => ({}))) as {
      id?: string;
      error?: string;
    };
    if (response.ok && result.id) return { kind: "saved", id: result.id };
    return {
      kind: "failed",
      status: response.status,
      message: failureMessage(response.status, result),
    };
  } catch {
    return { kind: "failed", status: 0, message: failureMessage(500, {}) };
  }
}
