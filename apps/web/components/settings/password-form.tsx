import { PASSWORD_CHARS } from "@tableurdb/core";
import { Button, Input, Label } from "@tableurdb/ui";
import { useLingui } from "@lingui/react/macro";
import { useState, type SubmitEvent } from "react";
import { toast } from "sonner";
import { refusedAs } from "../../lib/errors";
import { newPasswordNeeds, useNeeds } from "../../lib/form-needs";
import { trpc } from "../../lib/trpc";
import { Refusal, useRefusal } from "../shell/dialogs";

/** What a call threw, or null once it went through. */
async function failureOf(call: () => Promise<unknown>): Promise<unknown> {
  try {
    await call();
    return null;
  } catch (cause) {
    return cause;
  }
}

/**
 * The account's password, changed with the one it has. What it still
 * needs, and what the server refused (the current one wrong, a new one
 * too easy to guess), is said under the form, and the field to correct
 * takes the keyboard.
 */
export function PasswordForm(props: { minLength: number }) {
  const { t } = useLingui();
  const needs = useNeeds();
  const refusal = useRefusal();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    refusal.clear();
    const ready = needs.met([
      {
        missing: !current,
        say: t`Enter your current password.`,
        field: "password-current",
      },
      ...newPasswordNeeds({
        password: next,
        again,
        minLength: props.minLength,
        fields: { password: "password-new", again: "password-again" },
        say: {
          short: t`Choose a password of at least ${{ minLength: props.minLength }} characters.`,
          long: t`A password takes at most ${{ max: PASSWORD_CHARS }} characters.`,
          differ: t`The two new passwords differ.`,
        },
      }),
    ]);
    if (!ready) return;
    setBusy(true);
    const failure = await failureOf(() =>
      trpc.auth.changePassword.mutate({ current, password: next }),
    );
    setBusy(false);
    if (failure) {
      // A wrong current password is said as such: the sign-in's words
      // name an address, which nobody typed here.
      const wrongCurrent = refusedAs(failure, "invalid_credentials");
      if (wrongCurrent) refusal.show(t`This is not your current password.`);
      else refusal.say(failure);
      // The button was off while it was sent: the keyboard goes to the
      // field to correct, not back to the top of the page.
      document
        .getElementById(wrongCurrent ? "password-current" : "password-new")
        ?.focus();
      return;
    }
    setCurrent("");
    setNext("");
    setAgain("");
    toast.success(t`Password changed. Your other sessions ended.`);
  }

  return (
    <form className="flex max-w-sm flex-col gap-2" noValidate onSubmit={submit}>
      <Label htmlFor="password-current">{t`Current password`}</Label>
      <Input
        id="password-current"
        type="password"
        autoComplete="current-password"
        aria-invalid={needs.invalid("password-current")}
        value={current}
        onChange={(event) => setCurrent(event.target.value)}
      />
      <Label htmlFor="password-new">{t`New password`}</Label>
      <Input
        id="password-new"
        type="password"
        autoComplete="new-password"
        aria-invalid={needs.invalid("password-new")}
        value={next}
        onChange={(event) => setNext(event.target.value)}
      />
      <Label htmlFor="password-again">{t`New password, again`}</Label>
      <Input
        id="password-again"
        type="password"
        autoComplete="new-password"
        aria-invalid={needs.invalid("password-again")}
        value={again}
        onChange={(event) => setAgain(event.target.value)}
      />
      <Refusal text={needs.said ?? refusal.text} className="mt-1" />
      <Button type="submit" className="self-start" disabled={busy}>
        {t`Change the password`}
      </Button>
    </form>
  );
}
