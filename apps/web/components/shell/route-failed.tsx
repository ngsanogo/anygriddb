import { Button, Loading, SkeletonText } from "@tableurdb/ui";
import { useLingui } from "@lingui/react/macro";
import { CloudOff, RotateCw } from "lucide-react";
import { use, useEffect, useState } from "react";
import type { AfterFailedLoad } from "../../lib/load-failure";
import { lostPieces } from "../../lib/lost-pieces";
import { PageCrashed, PageInShell } from "./page-crashed";

/**
 * What takes the place of a page that could not be drawn: its code did not
 * come, or came and failed.
 */
export function RouteFailed({ error }: { error: unknown }) {
  const fate = lostPieces.fateOf(error);
  return fate ? <CodeMissing fate={fate} /> : <PageCrashed />;
}

/**
 * In place of a page whose code did not come. While the server is away it
 * says so and opens the page once it is back; the app stays around it, and
 * someone who goes elsewhere meanwhile is not brought back.
 */
function CodeMissing({ fate }: { fate: Promise<AfterFailedLoad> }) {
  const { t } = useLingui();
  const Frame = use(PageInShell) ? "div" : "main";
  // Until the server was asked, as when the page is about to be reloaded.
  const [known, setKnown] = useState<AfterFailedLoad>("reload");
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    const here = new AbortController();
    void fate.then((next) => {
      if (here.signal.aborted) return;
      setKnown(next);
      if (next === "wait") void lostPieces.reloadOnceBack(here.signal);
    });
    return () => here.abort();
  }, [fate]);

  if (known === "leave") return <PageCrashed />;
  if (known === "reload") {
    return (
      <Loading className="flex-1 p-6">
        <SkeletonText lines={2} className="max-w-xl" />
      </Loading>
    );
  }
  return (
    <Frame className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      <CloudOff className="h-6 w-6 text-warning" aria-hidden />
      <div role="alert" className="flex flex-col items-center gap-3">
        <h1 className="text-title font-semibold">{t`The server does not answer`}</h1>
        <p className="max-w-md text-sm text-muted-foreground">
          {t`This page opens by itself once it is back.`}
        </p>
      </div>
      <Button
        size="sm"
        variant="outline"
        disabled={asking}
        onClick={() => {
          setAsking(true);
          void lostPieces.reloadIfBack().then((back) => {
            if (!back) setAsking(false);
          });
        }}
      >
        <RotateCw className="h-4 w-4" aria-hidden />
        {t`Try again`}
      </Button>
    </Frame>
  );
}
