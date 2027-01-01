import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { DomainError } from "../../../domain/entity/DomainError.js";
export const cookieValue = (cookie: string, name: string) =>
  cookie.match(new RegExp(`${name}=([^;]+)`))?.[1] ?? "";
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
export const requestBody = async (
  context: Context,
): Promise<Record<string, unknown>> => {
  try {
    const value: unknown = await context.req.json();
    return isRecord(value) ? value : {};
  } catch {
    return {};
  }
};
export const responseError = (context: Context, error: unknown) => {
  if (!(error instanceof DomainError)) throw error;
  const statuses: Record<DomainError["status"], ContentfulStatusCode> = {
    unauthorized: 401,
    forbidden: 403,
    notFound: 404,
    conflict: 409,
    badRequest: 400,
    tooManyRequests: 429,
    unavailable: 503,
  };
  return context.json({ error: error.message }, statuses[error.status]);
};
