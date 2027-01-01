import { type FormEvent, useId } from "react";
import { Button, Card, Input } from "../../../../adapter/presentation/ui";

export function PasswordResetRequestForm({
  submitted,
  onSubmit,
}: {
  submitted: boolean;
  onSubmit: (email: string) => void;
}) {
  const emailId = useId();
  return (
    <Card className="login-card stacked-form">
      <h1>パスワードの再設定</h1>
      {submitted ? (
        <p role="status">メールを送信しました。受信箱を確認してください。</p>
      ) : (
        <form
          onSubmit={(event: FormEvent<HTMLFormElement>) => {
            event.preventDefault();
            onSubmit(
              (
                event.currentTarget.elements.namedItem(
                  "email",
                ) as HTMLInputElement
              ).value,
            );
          }}
        >
          <label htmlFor={emailId}>
            メールアドレス
            <Input
              id={emailId}
              name="email"
              type="email"
              autoComplete="email"
              required
            />
          </label>
          <Button type="submit" className="primary">
            再設定のメールを送る
          </Button>
        </form>
      )}
    </Card>
  );
}
