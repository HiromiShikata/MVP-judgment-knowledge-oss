import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ApiFailureNotice } from "../../adapter/presentation/ApiFailureNotice";
import { Page } from "../../adapter/presentation/layout";
import { useCanManageContract } from "../../adapter/presentation/sessionPermissions";
import { Card } from "../../adapter/presentation/ui";
import { useApi } from "../../adapter/repository/useApi";
import { PasswordResetConfirmForm } from "./adapter/presentation/PasswordResetConfirmForm";
import { PasswordResetRequestForm } from "./adapter/presentation/PasswordResetRequestForm";
import { RecoveryCodesPanel } from "./adapter/presentation/RecoveryCodesPanel";
import { SecondFactorForm } from "./adapter/presentation/SecondFactorForm";
import { TotpDisableForm } from "./adapter/presentation/TotpDisableForm";
import { TotpEnrollmentPanel } from "./adapter/presentation/TotpEnrollmentPanel";
import { TotpStatusCard } from "./adapter/presentation/TotpStatusCard";
import {
  confirmPasswordReset,
  confirmTotpEnrollment,
  disableTotp,
  requestPasswordReset,
  startTotpEnrollment,
  verifySecondFactor,
} from "./adapter/repository/accountSecurityApi";
import type {
  SecondFactorMode,
  TotpEnrollment,
} from "./domain/accountSecurity";

export function PasswordResetPage() {
  const [submitted, setSubmitted] = useState(false);
  return (
    <div className="login-screen">
      <PasswordResetRequestForm
        submitted={submitted}
        onSubmit={(email) => {
          void requestPasswordReset(email).then(() => setSubmitted(true));
        }}
      />
    </div>
  );
}

export function PasswordResetConfirmPage() {
  const token = new URLSearchParams(window.location.search).get("token") ?? "";
  const [state, setState] = useState<"editing" | "done" | "invalid">(
    token === "" ? "invalid" : "editing",
  );
  return (
    <div className="login-screen">
      <PasswordResetConfirmForm
        state={state}
        onSubmit={(password) => {
          void confirmPasswordReset(token, password).then((ok) =>
            setState(ok ? "done" : "invalid"),
          );
        }}
      />
    </div>
  );
}

export function LoginSecondFactorPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<SecondFactorMode>("totp");
  const [invalid, setInvalid] = useState(false);
  return (
    <div className="login-screen">
      <SecondFactorForm
        mode={mode}
        invalid={invalid}
        onModeChange={setMode}
        onSubmit={(code) => {
          void verifySecondFactor(code).then((ok) => {
            if (ok) navigate("/");
            else setInvalid(true);
          });
        }}
      />
    </div>
  );
}

export function LoginEnrollmentPage() {
  const navigate = useNavigate();
  const [enrollment, setEnrollment] = useState<TotpEnrollment | null>(null);
  const [failed, setFailed] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  useEffect(() => {
    void startTotpEnrollment().then((started) => {
      if (started) setEnrollment(started);
      else setFailed(true);
    });
  }, []);
  if (failed)
    return (
      <div className="login-screen">
        <Card className="login-card">
          <p role="alert" className="alert">
            登録を開始できません。ログインからやり直してください。
          </p>
        </Card>
      </div>
    );
  if (recoveryCodes)
    return (
      <div className="login-screen">
        <RecoveryCodesPanel
          className="login-card"
          codes={recoveryCodes}
          onDone={() => navigate("/")}
        />
      </div>
    );
  if (!enrollment) return null;
  return (
    <div className="login-screen">
      <TotpEnrollmentPanel
        className="login-card"
        enrollment={enrollment}
        invalid={invalid}
        onConfirm={(code) => {
          void confirmTotpEnrollment(code).then((codes) => {
            if (codes) setRecoveryCodes(codes);
            else setInvalid(true);
          });
        }}
      />
    </div>
  );
}

export function AccountSecurityPage() {
  const canManageContract = useCanManageContract();
  const session = useApi<{ totpEnabled: boolean }>("/api/session", {
    totpEnabled: false,
  });
  const [enabledNow, setEnabledNow] = useState<boolean | null>(null);
  const [enrollment, setEnrollment] = useState<TotpEnrollment | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [disableStatus, setDisableStatus] = useState<
    "idle" | "disabled" | "refused" | "failed"
  >("idle");
  if (session.loading)
    return (
      <section className="page">
        <Card>
          <p role="status">読み込み中</p>
        </Card>
      </section>
    );
  if (session.failure !== null)
    return (
      <section className="page">
        <ApiFailureNotice
          failure={session.failure}
          canManageContract={canManageContract}
        />
      </section>
    );
  const enabled = enabledNow ?? session.data.totpEnabled;
  return (
    <section className="page">
      <Page title="セキュリティ">
        {recoveryCodes ? (
          <RecoveryCodesPanel
            codes={recoveryCodes}
            onDone={() => setRecoveryCodes(null)}
          />
        ) : enrollment ? (
          <TotpEnrollmentPanel
            enrollment={enrollment}
            invalid={invalid}
            onConfirm={(code) => {
              void confirmTotpEnrollment(code).then((codes) => {
                if (codes) {
                  setEnrollment(null);
                  setEnabledNow(true);
                  setRecoveryCodes(codes);
                } else setInvalid(true);
              });
            }}
          />
        ) : (
          <TotpStatusCard
            enabled={enabled}
            notice={
              disableStatus === "disabled"
                ? "二要素認証を無効にしました。"
                : null
            }
            onStartEnrollment={() => {
              void startTotpEnrollment().then(setEnrollment);
            }}
          />
        )}
        {enabled && (
          <TotpDisableForm
            status={disableStatus}
            onSubmit={(password) => {
              void disableTotp(password).then((status) => {
                setDisableStatus(status);
                if (status === "disabled") setEnabledNow(false);
              });
            }}
          />
        )}
      </Page>
    </section>
  );
}
