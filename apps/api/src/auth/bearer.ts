const SCHEME = "bearer ";

/**
 * The token an `Authorization: Bearer` header carries, undefined for
 * another scheme or none. The scheme is read in any case, as HTTP asks (RFC
 * 9110, section 11.1): a client may send back the `bearer` it was answered.
 */
export function bearerToken(header: string | undefined): string | undefined {
  return header?.slice(0, SCHEME.length).toLowerCase() === SCHEME
    ? header.slice(SCHEME.length).trim()
    : undefined;
}
