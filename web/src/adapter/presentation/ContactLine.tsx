export function ContactLine({ email }: { email: string | null }) {
  if (email === null) return null;
  return (
    <p className="contact-line">
      お問い合わせ <a href={`mailto:${email}`}>{email}</a>
    </p>
  );
}
