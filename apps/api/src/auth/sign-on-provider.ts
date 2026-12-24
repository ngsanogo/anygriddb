/** The ways someone else vouches for a person at sign-in. */
export const SIGN_ON_PROVIDERS = ["oidc", "saml", "github"] as const;

export type SignOnProvider = (typeof SIGN_ON_PROVIDERS)[number];

export function isSignOnProvider(value: unknown): value is SignOnProvider {
  return SIGN_ON_PROVIDERS.some((provider) => provider === value);
}
