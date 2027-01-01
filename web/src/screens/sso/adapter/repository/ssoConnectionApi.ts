import {
  type ApiFailure,
  readApiFailure,
} from "../../../../adapter/repository/apiFailure";
import type {
  SsoConnection,
  SsoConnectionInput,
} from "../../domain/ssoConnection";

export type SsoConnectionResult = {
  connection: SsoConnection | null;
  failure: ApiFailure | null;
};

const toResult = async (
  response: Response,
  fallback: string,
): Promise<SsoConnectionResult> =>
  response.ok
    ? {
        connection: (await response.json()) as SsoConnection,
        failure: null,
      }
    : {
        connection: null,
        failure: await readApiFailure(response, fallback),
      };

export async function getSsoConnection(): Promise<SsoConnectionResult> {
  return toResult(
    await fetch("/api/tenant-oidc-connection"),
    "読み込みに失敗しました",
  );
}

export async function saveSsoConnection(
  input: SsoConnectionInput,
): Promise<SsoConnectionResult> {
  return toResult(
    await fetch("/api/tenant-oidc-connection", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        issuer: input.issuer,
        clientId: input.clientId,
        clientSecret: input.clientSecret,
        enabled: input.enabled,
      }),
    }),
    "保存できませんでした",
  );
}
