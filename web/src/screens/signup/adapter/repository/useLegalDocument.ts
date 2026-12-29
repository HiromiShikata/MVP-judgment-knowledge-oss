import { useEffect, useState } from "react";
import type { LegalDocument, LegalKind } from "../../domain/signupTypes";
import { fetchLegalDocument } from "./signupApi";

export function useLegalDocument(kind: LegalKind): {
  document: LegalDocument | null;
  failed: boolean;
} {
  const [document, setDocument] = useState<LegalDocument | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    fetchLegalDocument(kind)
      .then((value) => {
        if (active) setDocument(value);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [kind]);
  return { document, failed };
}
