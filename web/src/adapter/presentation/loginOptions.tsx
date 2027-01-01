import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";

// Sign-in options that sit above the password form. The divider is shown only
// when one of them is rendered above it.
export function LoginAlternatives({
  googleLogin,
  paidFeaturesOn,
}: {
  googleLogin: ReactNode | null;
  paidFeaturesOn: boolean;
}) {
  return (
    <>
      {googleLogin}
      {paidFeaturesOn && (
        <form action="/api/auth/oidc/start" method="get">
          <label htmlFor="login-sso-email">
            会社のアカウントでログイン
            <Input
              id="login-sso-email"
              name="email"
              type="email"
              autoComplete="email"
              required
            />
          </label>
          <Button type="submit">シングルサインオンへ進む</Button>
        </form>
      )}
      {(googleLogin !== null || paidFeaturesOn) && (
        <div className="or">または</div>
      )}
    </>
  );
}

// The password reset link needs the e-mail settings of the paid features.
export function LoginLinks({ paidFeaturesOn }: { paidFeaturesOn: boolean }) {
  return (
    <nav className="login-links">
      {paidFeaturesOn && (
        <Link to="/password-reset">パスワードを忘れた場合</Link>
      )}
      {paidFeaturesOn && <Link to="/signup">新規登録</Link>}
    </nav>
  );
}
