import { type FormEvent, useState } from "react";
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
  const [terms, setTerms] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  return (
    <Card className="login-card stacked-form">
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
        <label className="agreement-check">
          <input
            type="checkbox"
            name="terms"
            checked={terms}
            onChange={(event) => setTerms(event.currentTarget.checked)}
          />
          <span>
            <a href="/legal/termsOfService" target="_blank" rel="noreferrer">
              利用規約
            </a>
            に同意します
          </span>
        </label>
        <label className="agreement-check">
          <input
            type="checkbox"
            name="privacy"
            checked={privacy}
            onChange={(event) => setPrivacy(event.currentTarget.checked)}
          />
          <span>
            <a href="/legal/privacyPolicy" target="_blank" rel="noreferrer">
              プライバシーポリシー
            </a>
            に同意します
          </span>
        </label>
        <Button
          type="submit"
          className="primary signup-main-button"
          disabled={!terms || !privacy || submitting}
        >
          登録する
        </Button>
      </form>
    </Card>
  );
}
