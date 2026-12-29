const internalHostSuffixes = [
  ".localhost",
  ".local",
  ".localdomain",
  ".internal",
  ".lan",
  ".home.arpa",
];

export const isAllowedOidcHost = (hostname: string): boolean => {
  const host = hostname.toLowerCase();
  const labels = host.split(".");
  if (labels.length < 2 || host === "localhost") return false;
  if (internalHostSuffixes.some((suffix) => host.endsWith(suffix)))
    return false;
  return /[a-z]/u.test(labels[labels.length - 1] ?? "");
};

const parseHttpsUrl = (value: string): URL | null => {
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.username !== "" ||
      url.password !== "" ||
      url.port !== "" ||
      !isAllowedOidcHost(url.hostname)
    )
      return null;
    return url;
  } catch {
    return null;
  }
};

export const parseAllowedOidcEndpointUrl = (value: string): URL | null =>
  parseHttpsUrl(value);

export const parseAllowedOidcIssuer = (value: string): string | null => {
  const url = parseHttpsUrl(value);
  if (url === null || url.search !== "" || url.hash !== "") return null;
  return value.replace(/\/+$/u, "");
};
