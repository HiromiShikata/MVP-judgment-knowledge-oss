export function JudgmentCaseContent({
  situation,
  decision,
  reason,
  deciders,
}: {
  situation: string;
  decision: string;
  reason: string;
  deciders?: { name: string; organizationName: string }[];
}) {
  const hasDisplayValue = (value: string) =>
    value.trim() !== "" &&
    !/^[()[\]{}（）「」『』【】<>〈〉《》〔〕［］｛｝]+$/u.test(value.trim());

  return (
    <>
      {situation && (
        <>
          <dt>状況</dt>
          <dd>{situation}</dd>
        </>
      )}
      {decision && (
        <>
          <dt>判断</dt>
          <dd>{decision}</dd>
        </>
      )}
      <dt>理由</dt>
      <dd>{reason || "—"}</dd>
      {deciders && (
        <>
          {(deciders.length === 0 ||
            deciders.some(
              (decider) => decider.name !== decider.organizationName,
            )) && (
            <>
              <dt>判断者</dt>
              <dd>
                {deciders
                  .filter(
                    (decider) =>
                      decider.name !== decider.organizationName &&
                      hasDisplayValue(decider.name),
                  )
                  .map((decider) => decider.name)
                  .join("、") || "—"}
              </dd>
            </>
          )}
          {deciders.some((decider) =>
            hasDisplayValue(decider.organizationName),
          ) && (
            <>
              <dt>組織</dt>
              <dd>
                {deciders
                  .filter((decider) =>
                    hasDisplayValue(decider.organizationName),
                  )
                  .map((decider) => decider.organizationName)
                  .join("、")}
              </dd>
            </>
          )}
        </>
      )}
    </>
  );
}
