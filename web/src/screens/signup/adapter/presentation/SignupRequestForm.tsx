import type { FormEvent } from "react";
import { useProductName } from "../../../../adapter/presentation/productName";
import { Button, Card, Input } from "../../../../adapter/presentation/ui";

export function SignupRequestForm({
  submitting,
  sent,
  failed,
  onSubmit,
}: {
  submitting: boolean;
  sent: boolean;
  failed: boolean;
  onSubmit: (email: string) => void;
}) {
  const productName = useProductName();
  if (sent)
    return (
      <Card className="login-card">
        <h1>確認メールを送りました</h1>
        <p>届いたメールのリンクを 24 時間以内に開いてください。</p>
      </Card>
    );
  return (
    <Card className="login-card">
      <h1>新規登録</h1>
      <p className="login-brand">{productName}</p>
      {failed && (
        <div role="alert" className="alert">
          送信できませんでした。時間をおいて再度お試しください。
        </div>
      )}
      <form
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          const email = (
            event.currentTarget.elements.namedItem("email") as HTMLInputElement
          ).value;
          onSubmit(email);
        }}
      >
        <label htmlFor="signup-email">
          メールアドレス
          <Input
            id="signup-email"
            name="email"
            type="email"
            autoComplete="email"
            required
          />
        </label>
        <Button type="submit" disabled={submitting}>
          確認メールを送る
        </Button>
      </form>
      <nav className="login-links">
        <a href="/legal/termsOfService">利用規約</a>
        <a href="/legal/privacyPolicy">プライバシーポリシー</a>
        <a href="/legal/commercialTransactions">特定商取引法に基づく表記</a>
      </nav>
    </Card>
  );
}
