import { type FormEvent, useId } from "react";
import { Button, Card, Input } from "../../../../adapter/presentation/ui";

export function TotpDisableForm({
  status,
  onSubmit,
}: {
  status: "idle" | "disabled" | "refused" | "failed";
  onSubmit: (password: string) => void;
}) {
  const passwordId = useId();
  return (
    <Card className="totp-disable">
      <h2>二要素認証の無効化</h2>
      {status === "disabled" && (
        <p role="status">二要素認証を無効にしました。</p>
      )}
      {status === "refused" && (
        <p role="alert" className="alert">
          この組織は二要素認証が必須のため、無効にできません。
        </p>
      )}
      {status === "failed" && (
        <p role="alert" className="alert">
          パスワードが正しくありません。
        </p>
      )}
      <form
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          onSubmit(
            (
              event.currentTarget.elements.namedItem(
                "password",
              ) as HTMLInputElement
            ).value,
          );
        }}
      >
        <label htmlFor={passwordId}>
          現在のパスワード
          <Input
            id={passwordId}
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </label>
        <Button type="submit">二要素認証を無効にする</Button>
      </form>
    </Card>
  );
}
