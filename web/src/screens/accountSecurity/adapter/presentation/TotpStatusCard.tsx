import { Button, Card } from "../../../../adapter/presentation/ui";

export function TotpStatusCard({
  enabled,
  notice,
  onStartEnrollment,
}: {
  enabled: boolean;
  notice: string | null;
  onStartEnrollment: () => void;
}) {
  return (
    <Card className="totp-status">
      <h2>二要素認証</h2>
      <p>
        状態: <strong>{enabled ? "オン" : "オフ"}</strong>
      </p>
      {notice !== null && <p role="status">{notice}</p>}
      {!enabled && (
        <Button type="button" onClick={onStartEnrollment}>
          認証アプリを登録する
        </Button>
      )}
    </Card>
  );
}
