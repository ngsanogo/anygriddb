const HTTPS_OR_LOOPBACK =
  /^(https:\/\/.+|http:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/.*)?)$/i;

/**
 * Whether an application may be sent back to this address with a code
 * (RFC 6749, 3.1.2): HTTPS, or HTTP on the machine's own loopback; no
 * fragment, and no account named in it. A backslash is refused: a
 * browser reads it as the end of the host.
 */
export function isRedirectAddress(address: string): boolean {
  if (
    address.length > 2_000 ||
    address.includes("\\") ||
    address.includes("#") ||
    !HTTPS_OR_LOOPBACK.test(address) ||
    !URL.canParse(address)
  ) {
    return false;
  }
  const url = new URL(address);
  return url.username === "" && url.password === "";
}

/** The addresses typed one per line, each once. */
export function redirectAddresses(text: string): string[] {
  const typed = text.split("\n").map((line) => line.trim());
  return [...new Set(typed.filter((line) => line !== ""))];
}
