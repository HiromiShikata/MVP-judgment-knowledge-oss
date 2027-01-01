import { type FormEvent, useId, useState } from "react";
import { Button, Card, Input } from "../../../../adapter/presentation/ui";
import type {
  SsoConnection,
  SsoConnectionInput,
} from "../../domain/ssoConnection";

export function SsoConnectionForm({
  connection,
  status,
  onSave,
}: {
  connection: SsoConnection | null;
  status: "idle" | "saved" | "failed";
  onSave: (input: SsoConnectionInput) => void;
}) {
  const issuerId = useId();
  const clientIdId = useId();
  const secretId = useId();
  const enabledId = useId();
  const callbackId = useId();
  const [copied, setCopied] = useState(false);
  const callbackUrl = connection?.callbackUrl ?? "";
  return (
    <Card>
      <h2>シングルサインオン</h2>
      {status === "saved" && <p role="status">保存しました。</p>}
      {status === "failed" && (
        <p role="alert" className="alert">
          保存できませんでした。入力内容を確認してください。
        </p>
      )}
      <form
        className="sso-form"
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          const elements = event.currentTarget.elements;
          onSave({
            issuer: (elements.namedItem("issuer") as HTMLInputElement).value,
            clientId: (elements.namedItem("clientId") as HTMLInputElement)
              .value,
            clientSecret: (
              elements.namedItem("clientSecret") as HTMLInputElement
            ).value,
            enabled: (elements.namedItem("enabled") as HTMLInputElement)
              .checked,
          });
        }}
      >
        <label htmlFor={issuerId}>
          発行者の URL
          <Input
            id={issuerId}
            name="issuer"
            type="url"
            inputMode="url"
            defaultValue={connection?.issuer ?? ""}
            placeholder="https://idp.example.com"
            required
          />
        </label>
        <label htmlFor={clientIdId}>
          クライアント ID
          <Input
            id={clientIdId}
            name="clientId"
            defaultValue={connection?.clientId ?? ""}
            required
          />
        </label>
        <label htmlFor={secretId}>
          クライアントシークレット
          <Input
            id={secretId}
            name="clientSecret"
            type="password"
            autoComplete="off"
            placeholder={
              connection?.hasClientSecret ? "変更する場合だけ入力" : ""
            }
            required={!connection?.hasClientSecret}
          />
        </label>
        <label htmlFor={enabledId} className="sso-check">
          <input
            id={enabledId}
            name="enabled"
            type="checkbox"
            defaultChecked={connection?.enabled ?? false}
          />
          有効
        </label>
        <Button type="submit" className="primary">
          保存
        </Button>
      </form>
      <h3>コールバック URL</h3>
      <label htmlFor={callbackId}>
        提供元に登録する URL
        <Input id={callbackId} readOnly value={callbackUrl} />
      </label>
      <Button
        type="button"
        onClick={() => {
          void navigator.clipboard.writeText(callbackUrl).then(() => {
            setCopied(true);
          });
        }}
      >
        コピー
      </Button>
      {copied && <p role="status">コピーしました。</p>}
    </Card>
  );
}
