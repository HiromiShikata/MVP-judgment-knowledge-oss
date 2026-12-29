import { useState } from "react";
import { Button, Card } from "../../../../adapter/presentation/ui";

export function TermsAgreementForm({
  submitting,
  error,
  onSubmit,
}: {
  submitting: boolean;
  error: string | null;
  onSubmit: () => void;
}) {
  const [terms, setTerms] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  return (
    <Card className="login-card">
      <h1>規約への同意</h1>
      {error !== null && (
        <div role="alert" className="alert">
          {error}
        </div>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <label className="agreement-check">
          <input
            type="checkbox"
            name="terms"
            checked={terms}
            onChange={(event) => setTerms(event.currentTarget.checked)}
          />
          <a href="/legal/termsOfService" target="_blank" rel="noreferrer">
            利用規約
          </a>
          に同意する
        </label>
        <label className="agreement-check">
          <input
            type="checkbox"
            name="privacy"
            checked={privacy}
            onChange={(event) => setPrivacy(event.currentTarget.checked)}
          />
          <a href="/legal/privacyPolicy" target="_blank" rel="noreferrer">
            プライバシーポリシー
          </a>
          に同意する
        </label>
        <p className="muted">
          <a
            href="/legal/commercialTransactions"
            target="_blank"
            rel="noreferrer"
          >
            特定商取引法に基づく表記
          </a>
        </p>
        <Button
          type="submit"
          className="primary signup-main-button"
          disabled={!terms || !privacy || submitting}
        >
          同意して次へ
        </Button>
      </form>
    </Card>
  );
}
