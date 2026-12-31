export function validateDocumentUrl(value: string): void {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Document URL not allowed: invalid URL");
  }
  if (url.protocol !== "https:")
    throw new Error("Document URL not allowed: protocol must be https");
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  const ipv4 = hostname.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  const first = Number(ipv4?.[1]);
  const second = Number(ipv4?.[2]);
  const ipv6Prefix = Number.parseInt(hostname.split(":")[0] ?? "", 16);
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    (ipv4 &&
      (first === 0 ||
        first === 10 ||
        first === 127 ||
        (first === 172 && second >= 16 && second <= 31) ||
        (first === 192 && second === 168) ||
        (first === 169 && second === 254))) ||
    (hostname.includes(":") &&
      (hostname === "::" ||
        hostname === "::1" ||
        hostname.startsWith("::ffff:") ||
        hostname.startsWith("0:0:0:0:0:ffff:") ||
        (ipv6Prefix >= 0xfc00 && ipv6Prefix <= 0xfdff) ||
        (ipv6Prefix >= 0xfe80 && ipv6Prefix <= 0xfebf)))
  )
    throw new Error("Document URL not allowed: private host");
}

export function isWebDocumentUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value);
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
}
