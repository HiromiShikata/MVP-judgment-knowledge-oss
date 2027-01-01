import type { FormResult } from "../repository/formResult";
import { ApiFailureNotice } from "./ApiFailureNotice";

export function FormResultNotice({
  result,
  canManageContract,
  role = "alert",
  className,
}: {
  result: FormResult;
  canManageContract: boolean;
  role?: "alert" | "status";
  className?: string;
}) {
  if (result.kind === "failure")
    return (
      <ApiFailureNotice
        failure={result.failure}
        canManageContract={canManageContract}
      />
    );
  return (
    <p role={role} className={className}>
      {result.text}
    </p>
  );
}
