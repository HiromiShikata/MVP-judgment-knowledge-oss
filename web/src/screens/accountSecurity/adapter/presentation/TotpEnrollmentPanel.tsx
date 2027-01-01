import { type FormEvent, useId } from "react";
import { Button, Card, Input } from "../../../../adapter/presentation/ui";
import { cn } from "../../../../lib/utils";
import type { TotpEnrollment } from "../../domain/accountSecurity";
import { totpQrDataUrl } from "./totpQrDataUrl";

export function TotpEnrollmentPanel({
  enrollment,
  invalid,
  onConfirm,
  className,
}: {
  enrollment: TotpEnrollment;
  invalid: boolean;
  onConfirm: (code: string) => void;
  className?: string;
}) {
  const codeId = useId();
  return (
    <Card className={cn("totp-enrollment", className)}>
      <h2>認証アプリの登録</h2>
      <img
        className="totp-qr"
        src={totpQrDataUrl(enrollment.otpauthUrl)}
        alt="認証アプリで読み取る QR コード"
        width={200}
        height={200}
      />
      <dl>
        <dt>秘密鍵</dt>
        <dd>
          <code className="break-all">{enrollment.secret}</code>
        </dd>
        <dt>リンク</dt>
        <dd>
          <a href={enrollment.otpauthUrl}>認証アプリで開く</a>
        </dd>
      </dl>
      {invalid && (
        <p role="alert" className="alert">
          コードが正しくありません。
        </p>
      )}
      <form
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          onConfirm(
            (event.currentTarget.elements.namedItem("code") as HTMLInputElement)
              .value,
          );
        }}
      >
        <label htmlFor={codeId}>
          認証アプリの 6 桁のコード
          <Input
            id={codeId}
            name="code"
            autoComplete="one-time-code"
            inputMode="numeric"
            pattern="[0-9]{6}"
            maxLength={6}
            required
          />
        </label>
        <Button type="submit" className="primary">
          登録を完了する
        </Button>
      </form>
    </Card>
  );
}
