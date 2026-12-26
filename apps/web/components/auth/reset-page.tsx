import { PASSWORD_CHARS } from "@tableurdb/core";
import {
  Button,
  Input,
  Label,
  Loading,
  SkeletonText,
  textLink,
} from "@tableurdb/ui";
import { useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useErrorText } from "../../lib/errors";
import { newPasswordNeeds, useNeeds } from "../../lib/form-needs";
import { usePageTab } from "../../lib/page-tab";
import { trpc, useTRPC } from "../../lib/trpc";
import { AuthFrame } from "./auth-frame";
import { LoadFailed } from "../shell/load-failed";

/**
 * Choosing a new password from a reset link (ADR 0043). The link works
 * once; the account's sessions end, and its second factor stays.
 */
export function ResetPasswordPage({ token }: { token: string }) {
  const { t } = useLingui();
  const errorText = useErrorText();
  usePageTab(t`Choose a new password`);
  const api = useTRPC();
  const link = useQuery({
    ...api.auth.resetLink.queryOptions({ token }),
    retry: false,
  });
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // What was set, once it is: a spent link no longer says it was a first.
  const [done, setDone] = useState<{ first: boolean } | null>(null);
  const needs = useNeeds();
  const minLength = link.data?.passwordMinLength ?? 12;
  const shownError = needs.said ?? error;
  const first = (done ?? link.data)?.first ?? false;
  return (
    <AuthFrame>
      <h1 className="mb-6 text-display font-semibold">
        {first ? t`Choose your password` : t`Choose a new password`}
      </h1>
      {link.isLoading ? (
        <Loading>
          <SkeletonText />
        </Loading>
      ) : null}
      {link.isError && !link.data ? <LoadFailed error={link.error} /> : null}
      {done ? (
        <div className="flex flex-col gap-3">
          <p role="status" className="text-sm">
            {first
              ? t`Your password is set. Sign in with it.`
              : t`Your password is changed, and every session of the account ended. Sign in with the new one.`}
          </p>
          <Button asChild>
            <Link to="/login">{t`Sign in`}</Link>
          </Button>
        </div>
      ) : link.data && !link.data.valid ? (
        <div className="flex flex-col gap-3">
          <p role="alert" className="text-sm">
            {t`This link no longer works: it was used, it expired, or a newer one replaced it. Ask for a new one.`}
          </p>
          <Link className={textLink("text-sm")} to="/login">
            {t`Back to sign-in`}
          </Link>
        </div>
      ) : link.data ? (
        <form
          className="flex flex-col gap-3"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            setError("");
            const ready = needs.met(
              newPasswordNeeds({
                password,
                again,
                minLength,
                fields: { password: "reset-password", again: "reset-again" },
                say: {
                  short: t`Choose a password of at least ${{ minLength }} characters.`,
                  long: t`A password takes at most ${{ max: PASSWORD_CHARS }} characters.`,
                  differ: t`The two passwords differ.`,
                },
              }),
            );
            if (!ready) return;
            setBusy(true);
            trpc.auth.resetPassword
              .mutate({ token, password })
              .then(() => setDone({ first }))
              .catch((cause: unknown) => {
                setError(errorText(cause));
                // The button was off while it was sent: the keyboard goes
                // back to the password to choose again.
                document.getElementById("reset-password")?.focus();
              })
              .finally(() => setBusy(false));
          }}
        >
          <Label htmlFor="reset-password">
            {first ? t`Password` : t`New password`}
          </Label>
          <Input
            id="reset-password"
            type="password"
            autoComplete="new-password"
            aria-invalid={needs.invalid("reset-password")}
            aria-describedby="reset-rule"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <Label htmlFor="reset-again">
            {first ? t`Password, again` : t`New password, again`}
          </Label>
          <Input
            id="reset-again"
            type="password"
            autoComplete="new-password"
            aria-invalid={needs.invalid("reset-again")}
            value={again}
            onChange={(event) => setAgain(event.target.value)}
          />
          <p id="reset-rule" className="text-xs text-muted-foreground">
            {t`At least ${{ minLength }} characters, and not a common password.`}
          </p>
          <Button type="submit" disabled={busy}>
            {t`Set the password`}
          </Button>
        </form>
      ) : null}
      {shownError ? (
        <p role="alert" className="mt-4 text-sm text-danger">
          {shownError}
        </p>
      ) : null}
    </AuthFrame>
  );
}
