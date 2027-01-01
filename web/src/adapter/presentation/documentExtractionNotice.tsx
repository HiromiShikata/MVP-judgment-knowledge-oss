export function DocumentExtractionNotice({ message }: { message: string }) {
  return (
    <>
      {message && (
        <p className="document-extraction-notice" role="alert">
          {message}
        </p>
      )}
    </>
  );
}
