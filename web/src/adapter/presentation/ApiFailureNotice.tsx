import { Link } from "react-router-dom";
import {
  type ApiFailure,
  paymentRequiredStatus,
} from "../repository/apiFailure";
import { Card } from "./ui";

export function ApiFailureNotice({
  failure,
  canManageContract,
}: {
  failure: ApiFailure;
  canManageContract: boolean;
}) {
  return (
    <Card>
      <p role="alert" className="alert">
        {failure.message}
      </p>
      {failure.status === paymentRequiredStatus &&
        (canManageContract ? (
          <Link className="button primary" to="/subscription">
            契約の画面を開く
          </Link>
        ) : (
          <p>会社の Owner に契約の手続きを依頼してください。</p>
        ))}
    </Card>
  );
}
