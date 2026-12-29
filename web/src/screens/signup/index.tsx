import { type ReactNode, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { Card } from "../../adapter/presentation/ui";
import { LegalDocumentView } from "./adapter/presentation/LegalDocumentView";
import { SessionLogoutButton } from "./adapter/presentation/SessionLogoutButton";
import { SignupConfirmation } from "./adapter/presentation/SignupConfirmation";
import { SignupRequestForm } from "./adapter/presentation/SignupRequestForm";
import { SignupVerifyForm } from "./adapter/presentation/SignupVerifyForm";
import { SubscriptionPlanChoice } from "./adapter/presentation/SubscriptionPlanChoice";
import { TermsAgreementForm } from "./adapter/presentation/TermsAgreementForm";
import { useLegalDocument } from "./adapter/repository/useLegalDocument";
import { useSignedInSession } from "./adapter/repository/useSignedInSession";
import { useSignupOffering } from "./adapter/repository/useSignupOffering";
import { signupPlanAccess } from "./domain/signupLanding";
import type { LegalKind } from "./domain/signupTypes";

const legalTitles: Record<LegalKind, string> = {
  termsOfService: "利用規約",
  privacyPolicy: "プライバシーポリシー",
  commercialTransactions: "特定商取引法に基づく表記",
};

const isLegalKind = (value: string | undefined): value is LegalKind =>
  value === "termsOfService" ||
  value === "privacyPolicy" ||
  value === "commercialTransactions";

const Public = ({ children }: { children: ReactNode }) => (
  <div className="login-screen">{children}</div>
);

const Unavailable = () => (
  <Card className="login-card">
    <p role="alert" className="alert">
      現在表示できません。時間をおいて再度お試しください。
    </p>
  </Card>
);

export function SignupPage() {
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <Public>
      <SignupRequestForm
        submitting={submitting}
        sent={sent}
        failed={failed}
        onSubmit={(email) => {
          setSubmitting(true);
          setFailed(false);
          void fetch("/api/public/signup-requests", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ email }),
          })
            .then((response) => {
              if (!response.ok) throw new Error(String(response.status));
              setSent(true);
            })
            .catch(() => setFailed(true))
            .finally(() => setSubmitting(false));
        }}
      />
    </Public>
  );
}

export function SignupVerifyPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Public>
      <SignupVerifyForm
        submitting={submitting}
        error={error}
        onSubmit={(values) => {
          setSubmitting(true);
          setError(null);
          void fetch("/api/public/signups", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ token, ...values }),
          })
            .then((response) => {
              if (response.status === 201) return navigate("/signup/plan");
              if (response.status === 409)
                return setError("このメールアドレスは登録済みです。");
              if (response.status === 400)
                return setError(
                  "このリンクは無効か期限切れです。最初からやり直してください。",
                );
              if (response.status === 503)
                return setError(
                  "現在登録できません。時間をおいて再度お試しください。",
                );
              return setError("登録できませんでした。");
            })
            .catch(() => setError("登録できませんでした。"))
            .finally(() => setSubmitting(false));
        }}
      />
    </Public>
  );
}

export function LegalPage() {
  const { kind } = useParams();
  if (!isLegalKind(kind)) return <Unavailable />;
  return <LegalDocumentScreen kind={kind} />;
}

function LegalDocumentScreen({ kind }: { kind: LegalKind }) {
  const { document, failed } = useLegalDocument(kind);
  if (failed) return <Unavailable />;
  if (document === null) return <p>読み込み中です。</p>;
  return (
    <section className="signup-page">
      <LegalDocumentView
        title={legalTitles[kind]}
        version={document.version}
        bodyMarkdown={document.bodyMarkdown}
      />
    </section>
  );
}

export function SignupPlanPage() {
  const navigate = useNavigate();
  const { offering, failed } = useSignupOffering();
  const signedIn = useSignedInSession();
  const logout = () => {
    void fetch("/api/session", { method: "DELETE" }).then(() =>
      navigate("/login"),
    );
  };
  if (failed || signedIn.failed)
    return (
      <section className="signup-page">
        <Unavailable />
      </section>
    );
  if (offering === null || signedIn.session === undefined)
    return (
      <section className="signup-page">
        <p>読み込み中です。</p>
      </section>
    );
  const access = signupPlanAccess(signedIn.session);
  if (access === "alreadyContracted")
    return (
      <section className="signup-page">
        <Card className="login-card">
          <p>この組織の契約はすでに手続きが済んでいます。</p>
          <Link to="/subscription">契約の画面を開く</Link>
        </Card>
      </section>
    );
  if (access === "ownerOnly")
    return (
      <section className="signup-page">
        <Card className="login-card">
          <p>契約の手続きは Owner が行います。</p>
          <SessionLogoutButton onLogout={logout} />
        </Card>
      </section>
    );
  return (
    <section className="signup-page">
      <SubscriptionPlanChoice
        plans={offering.plans}
        onChoose={(code) =>
          navigate(`/signup/agreement?plan=${encodeURIComponent(code)}`)
        }
      />
      {signedIn.session !== null && <SessionLogoutButton onLogout={logout} />}
    </section>
  );
}

export function SignupAgreementPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const planCode = params.get("plan") ?? "";
  const { offering, failed } = useSignupOffering();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (failed) return <Unavailable />;
  if (offering === null) return <p>読み込み中です。</p>;
  return (
    <section className="signup-page">
      <TermsAgreementForm
        submitting={submitting}
        error={error}
        onSubmit={() => {
          setSubmitting(true);
          setError(null);
          void fetch("/api/subscription/terms-agreements", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              termsOfServiceVersion: offering.legal.termsOfServiceVersion,
              privacyPolicyVersion: offering.legal.privacyPolicyVersion,
            }),
          })
            .then((response) => {
              if (response.ok)
                return navigate(
                  `/signup/confirm?plan=${encodeURIComponent(planCode)}`,
                );
              if (response.status === 409)
                return setError(
                  "規約が更新されました。画面を読み込み直してください。",
                );
              if (response.status === 401)
                return setError(
                  "登録の期限が切れました。最初からやり直してください。",
                );
              return setError("同意を記録できませんでした。");
            })
            .catch(() => setError("同意を記録できませんでした。"))
            .finally(() => setSubmitting(false));
        }}
      />
    </section>
  );
}

export function SignupConfirmPage() {
  const [params] = useSearchParams();
  const planCode = params.get("plan") ?? "";
  const { offering, failed } = useSignupOffering();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (failed) return <Unavailable />;
  if (offering === null) return <p>読み込み中です。</p>;
  const plan = offering.plans.find((item) => item.code === planCode);
  if (plan === undefined)
    return (
      <Card className="login-card">
        <p className="alert">プランが見つかりません。</p>
        <Link to="/signup/plan">プランを選び直す</Link>
      </Card>
    );
  return (
    <section className="signup-page">
      <SignupConfirmation
        plan={plan}
        submitting={submitting}
        error={error}
        onStart={() => {
          setSubmitting(true);
          setError(null);
          void fetch("/api/subscription/checkout-sessions", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ planCode: plan.code }),
          })
            .then(async (response) => {
              if (!response.ok) throw new Error(String(response.status));
              const body = (await response.json()) as { url: string };
              window.location.href = body.url;
            })
            .catch(() => setError("支払いの画面を開けませんでした。"))
            .finally(() => setSubmitting(false));
        }}
      />
    </section>
  );
}
