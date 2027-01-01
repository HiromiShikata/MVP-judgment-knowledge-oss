import { type FormEvent, useId, useState } from "react";
import { Button, Card, Input } from "../../../../adapter/presentation/ui";

export function PasswordResetConfirmForm({
  state,
  onSubmit,
}: {
  state: "editing" | "done" | "invalid";
  onSubmit: (password: string) => void;
}) {
  const passwordId = useId();
  const confirmId = useId();
  const [mismatch, setMismatch] = useState(false);
  if (state === "done")
    return (
      <Card className="login-card">
        <h1>新しいパスワードを設定しました</h1>
        <a href="/login">ログイン</a>
      </Card>
    );
  return (
    <Card className="login-card stacked-form">
      <h1>新しいパスワードの設定</h1>
      {state === "invalid" && (
        <p role="alert" className="alert">
          リンクが無効か期限切れです。再設定を最初からやり直してください。
        </p>
      )}
      {mismatch && (
        <p role="alert" className="alert">
          二つのパスワードが一致しません。
        </p>
      )}
      <form
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          const elements = event.currentTarget.elements;
          const password = (elements.namedItem("password") as HTMLInputElement)
            .value;
          const confirm = (elements.namedItem("confirm") as HTMLInputElement)
            .value;
          setMismatch(password !== confirm);
          if (password === confirm) onSubmit(password);
        }}
      >
        <label htmlFor={passwordId}>
          新しいパスワード（12文字以上）
          <Input
            id={passwordId}
            name="password"
            type="password"
            minLength={12}
            autoComplete="new-password"
            required
          />
        </label>
        <label htmlFor={confirmId}>
          新しいパスワード（確認）
          <Input
            id={confirmId}
            name="confirm"
            type="password"
            minLength={12}
            autoComplete="new-password"
            required
          />
        </label>
        <Button type="submit" className="primary">
          パスワードを設定する
        </Button>
      </form>
    </Card>
  );
}
