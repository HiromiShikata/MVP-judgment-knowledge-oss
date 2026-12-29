import type { FormEvent } from "react";
import { Button, Card, Input } from "../../../../adapter/presentation/ui";

export type SignupVerifyValues = {
  tenantName: string;
  userName: string;
  password: string;
};

export function SignupVerifyForm({
  submitting,
  error,
  onSubmit,
}: {
  submitting: boolean;
  error: string | null;
  onSubmit: (values: SignupVerifyValues) => void;
}) {
  return (
    <Card className="login-card">
      <h1>組織と利用者の登録</h1>
      {error !== null && (
        <div role="alert" className="alert">
          {error}
        </div>
      )}
      <form
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          const elements = event.currentTarget.elements;
          onSubmit({
            tenantName: (elements.namedItem("tenantName") as HTMLInputElement)
              .value,
            userName: (elements.namedItem("userName") as HTMLInputElement)
              .value,
            password: (elements.namedItem("password") as HTMLInputElement)
              .value,
          });
        }}
      >
        <label htmlFor="signup-tenant-name">
          組織名
          <Input id="signup-tenant-name" name="tenantName" required />
        </label>
        <label htmlFor="signup-user-name">
          氏名
          <Input
            id="signup-user-name"
            name="userName"
            autoComplete="name"
            required
          />
        </label>
        <label htmlFor="signup-password">
          パスワード（12 文字以上）
          <Input
            id="signup-password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={12}
            required
          />
        </label>
        <Button type="submit" disabled={submitting}>
          登録する
        </Button>
      </form>
    </Card>
  );
}
