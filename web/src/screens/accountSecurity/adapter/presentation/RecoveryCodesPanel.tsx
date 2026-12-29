import { Button, Card } from "../../../../adapter/presentation/ui";

export function RecoveryCodesPanel({
  codes,
  onDone,
}: {
  codes: string[];
  onDone: () => void;
}) {
  return (
    <Card>
      <h2>回復コード</h2>
      <ol className="recovery-codes">
        {codes.map((code) => (
          <li key={code}>
            <code>{code}</code>
          </li>
        ))}
      </ol>
      <Button type="button" onClick={onDone}>
        保存したので完了する
      </Button>
    </Card>
  );
}
