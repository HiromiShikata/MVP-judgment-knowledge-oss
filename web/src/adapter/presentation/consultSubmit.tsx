import { Search } from "lucide-react";
import {
  paymentRequiredReason,
  paymentRequiredStatus,
} from "../repository/apiFailure";
import { Button } from "./ui";

const genericFailure =
  "相談を送れませんでした。もう一度「相談する」を押してください。";
export function consultationFailureMessage(
  status: number,
  body: { error?: string },
): string {
  if (status === paymentRequiredStatus) return paymentRequiredReason;
  if ((status === 400 || status === 429) && body.error) return body.error;
  return status === 400 ? "入力内容を確認してください" : genericFailure;
}

export function ConsultSubmitButton({
  pending,
  onClick,
}: {
  pending: boolean;
  onClick: () => void;
}) {
  return (
    <Button className="primary" disabled={pending} onClick={onClick}>
      <Search aria-hidden="true" />
      {pending ? "過去の判断を探しています" : "相談する"}
    </Button>
  );
}
