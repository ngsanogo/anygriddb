import { Button, Input, Label, Spinner } from "@anygriddb/ui";
import { useLingui } from "@lingui/react/macro";
import { Lock } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { refusedAs, useErrorText } from "../../lib/errors";
import { LoadFailed } from "../shell/load-failed";

type ProofStorage = Pick<Storage, "getItem" | "setItem">;

function tabStorage(): ProofStorage | undefined {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

/** The key a link's proof is kept under for the tab. */
export function shareProofKey(token: string): string {
  return `ag_share_${token.slice(0, 12)}`;
}

/** The proof that a link's password was given, kept for the tab. */
export function readProof(
  key: string,
  storage: ProofStorage | undefined = tabStorage(),
): string | undefined {
  try {
    return storage?.getItem(key) ?? undefined;
  } catch {
    return undefined;
  }
}

/** Keeps a proof for the tab; blocked storage keeps it for this page only. */
export function keepProof(
  key: string,
  access: string,
  storage: ProofStorage | undefined = tabStorage(),
): void {
  try {
    storage?.setItem(key, access);
  } catch {
    // The access proof then lasts for this page only.
  }
}

export type OpenedShare<T extends { locked: boolean }> = {
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  data: T | null | undefined;
};

export type ShareOpening<T> =
  | { step: "loading" }
  | { step: "failed"; error: unknown }
  | { step: "unknown" }
  | { step: "locked"; data: T }
  | { step: "open"; data: T };

/**
 * A link that could not be read is not a link that does not exist: only
 * the server says that one, or that the address holds no link at all (one
 * cut short when it was copied), which trying again would not change.
 */
export function openingOf<T extends { locked: boolean }>(
  opened: OpenedShare<T>,
): ShareOpening<T> {
  if (opened.isLoading) return { step: "loading" };
  if (
    opened.isError &&
    !refusedAs(opened.error, "unknown_share", "invalid_input")
  ) {
    return { step: "failed", error: opened.error };
  }
  if (opened.isError || !opened.data) return { step: "unknown" };
  if (opened.data.locked) return { step: "locked", data: opened.data };
  return { step: "open", data: opened.data };
}

type Unlocked = { locked: boolean; access: string | null };

/** Why a password did not open its link. */
export type Unopened = { why: "wrong" } | { why: "refused"; error: unknown };

/**
 * Gives a link's password. A wrong one is told apart from one the server
 * did not judge (the link locked after too many guesses, the network gone):
 * said wrong, a right password would be looked for elsewhere.
 */
export async function tryPassword(
  ask: () => Promise<Unlocked>,
): Promise<{ why: "opened"; access: string | undefined } | Unopened> {
  try {
    const { locked, access } = await ask();
    if (locked) return { why: "wrong" };
    return { why: "opened", access: access ?? undefined };
  } catch (error) {
    return { why: "refused", error };
  }
}

export function useShareAccess(token: string) {
  // An access proof outlives a reload of the tab, not the tab itself.
  const proofKey = shareProofKey(token);
  const [granted, setGranted] = useState(() => readProof(proofKey));
  const [password, setPassword] = useState("");
  const [unopened, setUnopened] = useState<Unopened | null>(null);
  const [checking, setChecking] = useState(false);

  // A link without a password hands out its proof on the first read.
  const accessOf = (handed: string | null | undefined) =>
    granted ?? handed ?? undefined;

  return {
    proofKey,
    granted,
    password,
    setPassword,
    unopened,
    checking,
    accessOf,
    async unlock(ask: (password: string) => Promise<Unlocked>) {
      setChecking(true);
      const answer = await tryPassword(() => ask(password));
      if (answer.why === "opened") {
        setUnopened(null);
        setGranted(answer.access);
      } else {
        setUnopened(answer);
      }
      setChecking(false);
    },
  };
}

function useKeptProof(proofKey: string, access: string | undefined) {
  useEffect(() => {
    if (!access) return;
    keepProof(proofKey, access);
  }, [access, proofKey]);
}

export function ShareOpened<
  T extends { locked: boolean; access?: string | null },
>(props: {
  opened: OpenedShare<T>;
  share: ReturnType<typeof useShareAccess>;
  unlock: () => Promise<unknown>;
  children: (
    data: Extract<T, { locked: false }>,
    access: string | undefined,
  ) => ReactNode;
}) {
  const { t } = useLingui();
  const opening = openingOf(props.opened);
  const access = props.share.accessOf(props.opened.data?.access);
  useKeptProof(props.share.proofKey, access);

  if (opening.step === "loading") {
    return (
      <div className="flex h-screen items-center justify-center">
        <Spinner />
      </div>
    );
  }
  if (opening.step === "failed") {
    return <LoadFailed fullScreen error={opening.error} />;
  }
  if (opening.step === "unknown") {
    return (
      <main className="flex h-screen flex-col items-center justify-center gap-3 p-10 text-center">
        <p role="status" className="text-muted-foreground">
          {t`This link does not exist, has expired, or was revoked.`}
        </p>
        <Link className="text-sm text-primary hover:underline" to="/login">
          {t`Sign in`}
        </Link>
      </main>
    );
  }
  if (opening.step === "locked") {
    return (
      <ShareLocked
        password={props.share.password}
        onPassword={props.share.setPassword}
        unopened={props.share.unopened}
        checking={props.share.checking}
        onSubmit={() => void props.unlock()}
      />
    );
  }
  return props.children(opening.data as Extract<T, { locked: false }>, access);
}

/** A link's password asked, before anything it shows. */
function ShareLocked(props: {
  password: string;
  onPassword: (password: string) => void;
  unopened: Unopened | null;
  checking: boolean;
  onSubmit: () => void;
}) {
  const { t } = useLingui();
  const errorText = useErrorText();
  return (
    <main className="flex h-screen items-center justify-center p-6">
      <form
        className="flex w-full max-w-sm flex-col gap-3 rounded-sm border border-border bg-card p-6"
        onSubmit={(event) => {
          event.preventDefault();
          props.onSubmit();
        }}
      >
        <Lock className="h-6 w-6 text-primary" aria-hidden />
        <Label htmlFor="share-password">
          {t`This link is password protected.`}
        </Label>
        <Input
          id="share-password"
          type="password"
          autoFocus
          value={props.password}
          onChange={(event) => props.onPassword(event.target.value)}
        />
        {props.unopened ? (
          <p role="alert" className="text-sm text-danger">
            {props.unopened.why === "wrong"
              ? t`Wrong password`
              : errorText(props.unopened.error)}
          </p>
        ) : null}
        <Button type="submit" disabled={props.checking || !props.password}>
          {t`Open`}
        </Button>
      </form>
    </main>
  );
}
