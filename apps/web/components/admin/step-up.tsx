import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  Input,
  Label,
} from "@anygriddb/ui";
import { useLingui } from "@lingui/react/macro";
import {
  useCallback,
  useEffect,
  useState,
  type ReactNode,
  type SubmitEvent,
} from "react";
import { toast } from "sonner";
import { reasonOf } from "../../lib/errors";
import { setProofAsker } from "../../lib/proof";
import { trpc } from "../../lib/trpc";
import { Refusal, useRefusal } from "../shell/dialogs";
import { stepUpFields, type StepUpNeed } from "./step-up-model";

/**
 * The keyboard goes back to the dialog the proof was asked over. The
 * button that had it waits for the answer, disabled, and cannot take it:
 * left on the page, Escape no longer closed that dialog.
 */
function backToDialog(): void {
  setTimeout(() => {
    if (document.activeElement !== document.body) return;
    const open = document.querySelectorAll<HTMLElement>('[role="dialog"]');
    open[open.length - 1]?.focus();
  }, 50);
}

/** What the server answers of a proof, or null once it took it. */
async function sendProof(proof: {
  password?: string;
  factorCode?: string;
}): Promise<{ cause: unknown } | null> {
  try {
    await trpc.admin.stepUp.mutate(proof);
    return null;
  } catch (cause) {
    return { cause };
  }
}

/**
 * Asks the person for the proof, once the server refused a change for
 * want of it: the password or the second factor, which stays fresh for
 * five minutes. A session opened by single sign-on proves itself by a
 * new sign-in, which only the person can do.
 */
function useStepUp() {
  const { t } = useLingui();
  const [pending, setPending] = useState<{
    needs: StepUpNeed;
    resolve: (ok: boolean) => void;
  } | null>(null);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const refusal = useRefusal();

  const ensure = useCallback(async (): Promise<boolean> => {
    const status = await trpc.admin.stepUpStatus.query();
    if (status.fresh) return true;
    if (status.needs === "sign_in") {
      toast.error(
        t`Sign out, sign in again, and do this within five minutes: your sign-in is the proof it asks for.`,
      );
      return false;
    }
    return await new Promise<boolean>((resolve) => {
      setPassword("");
      setCode("");
      setPending({ needs: status.needs, resolve });
    });
  }, [t]);

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (!pending || busy) return;
    const fields = stepUpFields(pending.needs);
    if (!(fields.password && password) && !(fields.code && code)) return;
    refusal.clear();
    setBusy(true);
    const refused = await sendProof({
      ...(fields.password && password ? { password } : {}),
      ...(fields.code && code ? { factorCode: code } : {}),
    });
    setBusy(false);
    if (refused === null) {
      pending.resolve(true);
      setPending(null);
      backToDialog();
    } else if (reasonOf(refused.cause).code === "invalid_credentials") {
      // No address was asked for here: its sentence names one.
      refusal.show(t`Wrong password or code`);
    } else {
      refusal.say(refused.cause);
    }
  }

  function cancel(): void {
    refusal.clear();
    pending?.resolve(false);
    setPending(null);
    backToDialog();
  }

  const fields = pending ? stepUpFields(pending.needs) : null;
  const dialog: ReactNode =
    pending && fields ? (
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) cancel();
        }}
      >
        <DialogContent
          disposable
          title={t`Confirm it is you`}
          description={t`A change made in Administration asks for your password or second factor again. The proof stays valid for five minutes.`}
        >
          <form
            noValidate
            className="flex flex-col gap-2"
            onSubmit={(event) => void submit(event)}
          >
            {fields.password ? (
              <>
                <Label htmlFor="step-up-password">{t`Password`}</Label>
                <Input
                  id="step-up-password"
                  type="password"
                  autoFocus // NOSONAR: the one thing this dialog asks for
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </>
            ) : null}
            {fields.code ? (
              <>
                <Label htmlFor="step-up-code">
                  {t`Authenticator or backup code`}
                </Label>
                <Input
                  id="step-up-code"
                  autoComplete="one-time-code"
                  autoFocus={!fields.password} // NOSONAR: as above
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                />
              </>
            ) : null}
            <Refusal text={refusal.text} />
            <DialogFooter>
              <Button variant="ghost" onClick={cancel} disabled={busy}>
                {t`Cancel`}
              </Button>
              <Button
                type="submit"
                disabled={
                  busy ||
                  (fields.password && !password && !code) ||
                  (!fields.password && fields.code && !code)
                }
              >
                {t`Confirm`}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    ) : null;

  return { ensure, dialog };
}

/**
 * Asks for the proof whenever the server refuses a change for want of it
 * (`lib/proof.ts`), for every page of Administration: mounted once, in
 * its shell.
 */
export function ProofGate() {
  const { ensure, dialog } = useStepUp();
  useEffect(() => {
    setProofAsker(ensure);
    return () => setProofAsker(null);
  }, [ensure]);
  return dialog;
}
