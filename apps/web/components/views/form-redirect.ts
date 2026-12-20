/**
 * Whether the server keeps an address as a form's redirect: HTTPS, with a
 * host, nothing it cannot parse.
 */
export function isRedirectAddress(address: string): boolean {
  return /^https:\/\//i.test(address) && URL.canParse(address);
}

/** Navigate away after a successful form submit when a https URL is set. */
export function formRedirectAfterSubmit(url: string | undefined): boolean {
  if (!url || !/^https:\/\//i.test(url)) return false;
  window.location.assign(url);
  return true;
}
