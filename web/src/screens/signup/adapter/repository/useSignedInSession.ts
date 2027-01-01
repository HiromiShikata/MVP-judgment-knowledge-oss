import { useEffect, useState } from "react";
import type { SignedInSession } from "../../domain/signupLanding";

export function useSignedInSession(): {
  session: SignedInSession | null | undefined;
  failed: boolean;
} {
  const [session, setSession] = useState<SignedInSession | null | undefined>(
    undefined,
  );
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    fetch("/api/session")
      .then(async (response) => {
        if (response.status === 401) return null;
        if (!response.ok) throw new Error(String(response.status));
        return (await response.json()) as SignedInSession;
      })
      .then((value) => {
        if (active) setSession(value);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, []);
  return { session, failed };
}
