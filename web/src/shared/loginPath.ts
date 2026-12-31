export function safeNextPath(search: string): string {
  const next = new URLSearchParams(search).get("next");
  if (
    !next?.startsWith("/") ||
    next.startsWith("//") ||
    next.includes("\\") ||
    [...next].some(
      (character) =>
        character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
    )
  )
    return "/";
  return next;
}

export function loginPathFor(pathname: string, search: string): string {
  return `/login?${new URLSearchParams({ next: pathname + search })}`;
}
