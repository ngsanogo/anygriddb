import { Link } from "@tanstack/react-router";
import { useLingui } from "@lingui/react/macro";
import { AuthFrame } from "../auth/auth-frame";

/**
 * An address the app has no page for. It sits in the frame of the pages
 * outside the app, which says whose instance this is, since the person may
 * not be signed in.
 */
export function NotFound() {
  const { t } = useLingui();
  return (
    <AuthFrame>
      <h1 className="mb-3 text-display font-semibold">{t`Page not found`}</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        {t`No page has this address. It may have been mistyped, or the page may have moved.`}
      </p>
      <Link
        to="/"
        className="text-sm text-primary underline underline-offset-2"
      >
        {t`Back to home`}
      </Link>
    </AuthFrame>
  );
}
