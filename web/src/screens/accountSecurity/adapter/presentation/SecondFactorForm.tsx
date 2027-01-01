import { type FormEvent, useId } from "react";
import { Button, Card, Input } from "../../../../adapter/presentation/ui";
import type { SecondFactorMode } from "../../domain/accountSecurity";

export function SecondFactorForm({
  mode,
  invalid,
  onModeChange,
  onSubmit,
}: {
  mode: SecondFactorMode;
  invalid: boolean;
  onModeChange: (mode: SecondFactorMode) => void;
  onSubmit: (code: string) => void;
}) {
  const codeId = useId();
  const isTotp = mode === "totp";
  return (
    <Card className="login-card">
      <h1>{isTotp ? "認証コード" : "回復コード"}</h1>
      {invalid && (
        <p role="alert" className="alert">
          コードが正しくないか、期限が切れています。
        </p>
      )}
      <form
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          onSubmit(
            (event.currentTarget.elements.namedItem("code") as HTMLInputElement)
              .value,
          );
        }}
      >
        <label htmlFor={codeId}>
          {isTotp ? "認証アプリの 6 桁のコード" : "回復コード（8 文字）"}
          <Input
            id={codeId}
            name="code"
            autoComplete="one-time-code"
            inputMode={isTotp ? "numeric" : "text"}
            pattern={isTotp ? "[0-9]{6}" : undefined}
            maxLength={isTotp ? 6 : 12}
            required
          />
        </label>
        <Button type="submit" className="primary">
          確認する
        </Button>
      </form>
      <Button
        type="button"
        className="mode-switch"
        onClick={() => onModeChange(isTotp ? "recoveryCode" : "totp")}
      >
        {isTotp ? "回復コードを使う" : "認証アプリのコードを使う"}
      </Button>
    </Card>
  );
}
