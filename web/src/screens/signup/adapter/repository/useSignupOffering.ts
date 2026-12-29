import { useEffect, useState } from "react";
import type { SignupOffering } from "../../domain/signupTypes";
import { fetchSignupOffering } from "./signupApi";

export function useSignupOffering(): {
  offering: SignupOffering | null;
  failed: boolean;
} {
  const [offering, setOffering] = useState<SignupOffering | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    fetchSignupOffering()
      .then((value) => {
        if (active) setOffering(value);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, []);
  return { offering, failed };
}
