import { Button, Card } from "../../../../adapter/presentation/ui";
import { cn } from "../../../../lib/utils";

export function RecoveryCodesPanel({
  codes,
  onDone,
  className,
}: {
  codes: string[];
  onDone: () => void;
  className?: string;
}) {
  return (
    <Card className={cn(className)}>
      <h2>回復コード</h2>
      <ol className="recovery-codes">
        {codes.map((code) => (
          <li key={code}>
            <code>{code}</code>
          </li>
        ))}
      </ol>
      <Button type="button" className="primary" onClick={onDone}>
        保存したので完了する
      </Button>
    </Card>
  );
}
