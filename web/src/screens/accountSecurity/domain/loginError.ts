export const passwordLoginFailed = "password";

export const loginErrorMessage = (code: string): string => {
  if (code === passwordLoginFailed)
    return "メールアドレスまたはパスワードが正しくありません";
  if (code === "sso")
    return "シングルサインオンでのログインに失敗しました。もう一度お試しください。";
  if (code === "google")
    return "Google アカウントでのログインに失敗しました。もう一度お試しください。";
  return "ログインできませんでした。もう一度お試しください。";
};
