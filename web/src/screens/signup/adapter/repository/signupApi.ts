import type {
  LegalDocument,
  LegalKind,
  SignupOffering,
} from "../../domain/signupTypes";

export const fetchSignupOffering = async (): Promise<SignupOffering> => {
  const response = await fetch("/api/public/plans");
  if (!response.ok) throw new Error(`plans ${response.status}`);
  return (await response.json()) as SignupOffering;
};

export const fetchLegalDocument = async (
  kind: LegalKind,
): Promise<LegalDocument> => {
  const response = await fetch(`/api/public/legal/${kind}`);
  if (!response.ok) throw new Error(`legal ${response.status}`);
  return (await response.json()) as LegalDocument;
};
