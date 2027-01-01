import { type ReactNode, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { useProductName } from "../../adapter/presentation/productName";
import { Card } from "../../adapter/presentation/ui";
import { LegalDocumentView } from "./adapter/presentation/LegalDocumentView";
import { SessionLogoutButton } from "./adapter/presentation/SessionLogoutButton";
import { SignupConfirmation } from "./adapter/presentation/SignupConfirmation";
import { SignupRequestForm } from "./adapter/presentation/SignupRequestForm";
import { SignupVerifyForm } from "./adapter/presentation/SignupVerifyForm";
import { SubscriptionPlanChoice } from "./adapter/presentation/SubscriptionPlanChoice";
import { useLegalDocument } from "./adapter/repository/useLegalDocument";
import { useSignedInSession } from "./adapter/repository/useSignedInSession";
import { useSignupOffering } from "./adapter/repository/useSignupOffering";
import { signupPlanAccess } from "./domain/signupLanding";
import type { LegalKind } from "./domain/signupTypes";

const legalTitles: Record<LegalKind, string> = {
  termsOfService: "利用規約",
  privacyPolicy: "プライバシーポリシー",
  commercialTransactions: "特定商取引法に基づく表示",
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
  const { offering } = useSignupOffering();
  const productName = useProductName();
  return (
    <Public>
      <SignupRequestForm
        submitting={submitting}
        sent={sent}
        failed={failed}
        productName={productName}
        contactEmail={offering?.contactEmail ?? null}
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
  const { offering, failed } = useSignupOffering();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (failed)
    return (
      <Public>
        <Unavailable />
      </Public>
    );
  if (offering === null)
    return (
      <Public>
        <p>読み込み中です。</p>
      </Public>
    );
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
            body: JSON.stringify({
              token,
              ...values,
              termsOfServiceVersion: offering.legal.termsOfServiceVersion,
              privacyPolicyVersion: offering.legal.privacyPolicyVersion,
            }),
          })
            .then(async (response) => {
              if (response.status === 201) return navigate("/signup/plan");
              if (response.status === 409) {
                const body = (await response.json().catch(() => null)) as {
                  error?: string;
                } | null;
                return setError(
                  body?.error === "TermsVersionChanged"
                    ? "規約が更新されました。画面を読み込み直してください。"
                    : "このメールアドレスは登録済みです。",
                );
              }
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
      <Public>
        <Unavailable />
      </Public>
    );
  if (offering === null || signedIn.session === undefined)
    return (
      <Public>
        <p>読み込み中です。</p>
      </Public>
    );
  const access = signupPlanAccess(signedIn.session);
  if (access === "alreadyContracted")
    return (
      <Public>
        <Card className="login-card">
          <p>この組織の契約はすでに手続きが済んでいます。</p>
          <Link to="/subscription">契約の画面を開く</Link>
        </Card>
      </Public>
    );
  if (access === "ownerOnly")
    return (
      <Public>
        <Card className="login-card">
          <p>契約の手続きは Owner が行います。</p>
          <SessionLogoutButton onLogout={logout} />
        </Card>
      </Public>
    );
  return (
    <Public>
      <SubscriptionPlanChoice
        plans={offering.plans}
        onChoose={(code) =>
          navigate(`/signup/confirm?plan=${encodeURIComponent(code)}`)
        }
      />
      {signedIn.session !== null && <SessionLogoutButton onLogout={logout} />}
    </Public>
  );
}

export function SignupConfirmPage() {
  const [params] = useSearchParams();
  const planCode = params.get("plan") ?? "";
  const { offering, failed } = useSignupOffering();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (failed)
    return (
      <Public>
        <Unavailable />
      </Public>
    );
  if (offering === null)
    return (
      <Public>
        <p>読み込み中です。</p>
      </Public>
    );
  const plan = offering.plans.find((item) => item.code === planCode);
  if (plan === undefined)
    return (
      <Public>
        <Card className="login-card">
          <p className="alert">プランが見つかりません。</p>
          <Link to="/signup/plan">プランを選び直す</Link>
        </Card>
      </Public>
    );
  return (
    <Public>
      <SignupConfirmation
        plan={plan}
        contactEmail={offering.contactEmail}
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
    </Public>
  );
}
