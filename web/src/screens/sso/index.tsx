import { useEffect, useState } from "react";
import { ApiFailureNotice } from "../../adapter/presentation/ApiFailureNotice";
import { useCanManageContract } from "../../adapter/presentation/sessionPermissions";
import {
  type ApiFailure,
  paymentRequiredFailure,
} from "../../adapter/repository/apiFailure";
import { SsoConnectionForm } from "./adapter/presentation/SsoConnectionForm";
import {
  getSsoConnection,
  saveSsoConnection,
} from "./adapter/repository/ssoConnectionApi";
import type { SsoConnection, SsoConnectionInput } from "./domain/ssoConnection";

export function SsoSettingsPage() {
  const canManageContract = useCanManageContract();
  const [connection, setConnection] = useState<SsoConnection | null>(null);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const [status, setStatus] = useState<"idle" | "saved" | "failed">("idle");
  useEffect(() => {
    void getSsoConnection().then((result) => {
      setConnection(result.connection);
      setFailure(result.failure);
    });
  }, []);
  return (
    <section className="page">
      {failure !== null && (
        <ApiFailureNotice
          failure={failure}
          canManageContract={canManageContract}
        />
      )}
      <SsoConnectionForm
        connection={connection}
        status={status}
        onSave={(input: SsoConnectionInput) => {
          void saveSsoConnection(input).then((result) => {
            if (result.connection === null) {
              setFailure(paymentRequiredFailure(result.failure));
              return setStatus("failed");
            }
            setConnection(result.connection);
            setFailure(null);
            setStatus("saved");
          });
        }}
      />
    </section>
  );
}
