import { Button, Input, Label, Spinner } from "@anygriddb/ui";
import { useLingui } from "@lingui/react/macro";
import { Lock } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { refusedAs } from "../../lib/errors";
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

export function useShareAccess(token: string) {
  // An access proof outlives a reload of the tab, not the tab itself.
  const proofKey = shareProofKey(token);
  const [granted, setGranted] = useState(() => readProof(proofKey));
  const [password, setPassword] = useState("");
  const [wrong, setWrong] = useState(false);
  const [checking, setChecking] = useState(false);

  const accessOf = (handed: string | null | undefined) =>
    granted ?? handed ?? undefined;

  return {
    proofKey,
    granted,
    password,
    setPassword,
    wrong,
    checking,
    accessOf,
    async unlock(
      ask: (password: string) => Promise<{
        locked: boolean;
        access: string | null;
      }>,
    ) {
      setChecking(true);
      let result: { locked: boolean; access: string | null } | undefined;
      try {
        result = await ask(password);
      } catch {
        setWrong(true);
      }
      if (result) {
        setWrong(result.locked);
        if (!result.locked) {
          const access = result.access;
          setGranted(access === null ? undefined : access);
        }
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
      <p className="p-10 text-center text-muted-foreground">
        {t`This link does not exist, has expired, or was revoked.`}
      </p>
    );
  }
  if (opening.step === "locked") {
    return (
      <ShareLocked
        password={props.share.password}
        onPassword={props.share.setPassword}
        wrong={props.share.wrong}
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
  wrong: boolean;
  checking: boolean;
  onSubmit: () => void;
}) {
  const { t } = useLingui();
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
          {t`This share is password protected.`}
        </Label>
        <Input
          id="share-password"
          type="password"
          autoFocus
          value={props.password}
          onChange={(event) => props.onPassword(event.target.value)}
        />
        {props.wrong ? (
          <p role="alert" className="text-sm text-danger">
            {t`Wrong password`}
          </p>
        ) : null}
        <Button type="submit" disabled={props.checking || !props.password}>
          {t`Open`}
        </Button>
      </form>
    </main>
  );
}
