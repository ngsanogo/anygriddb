import { Dialog, DialogContent, textLink, Tooltip } from "@tableurdb/ui";
import { useLingui } from "@lingui/react/macro";
import { ExternalLink, Info } from "lucide-react";
import { useEffect, useState } from "react";
import { SOURCE_URL } from "../../lib/source-address";

/** Opens the notice from anywhere, e.g. a menu item. */
export function openAbout(): void {
  window.dispatchEvent(new Event("tdb:about"));
}

/**
 * What someone who uses the software is told of it: whose work this is,
 * that it comes without warranty, under which license it may be used and
 * shared, and where that license, the source, and the libraries' own
 * licenses are. The two text files are written by the build
 * (`scripts/third-party-licenses.mjs`).
 */
export function AboutDialog() {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener("tdb:about", onOpen);
    return () => window.removeEventListener("tdb:about", onOpen);
  }, []);
  const links: Array<[string, string]> = [
    [SOURCE_URL, t`Source code`],
    ["/license.txt", t`The license`],
    ["/third-party-licenses.txt", t`Licenses of the libraries it uses`],
  ];
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent title={t`About TableurDB`}>
        <div className="flex flex-col gap-3 text-sm">
          <p>
            {t`TableurDB is free software: you may use it, study it, share it, and change it under the MIT License.`}
          </p>
          <p>{t`It comes with no warranty, to the extent the law allows.`}</p>
          <p className="text-muted-foreground">
            {t`Copyright © Issa Sanogo and the TableurDB contributors, and the authors of the libraries it is built with.`}
          </p>
          <ul className="flex flex-col gap-1.5">
            {links.map(([href, label]) => (
              <li key={href}>
                <a
                  className={textLink("inline-flex items-center gap-1")}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {label}
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                </a>
              </li>
            ))}
          </ul>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The notice on a page that has no menu to put it in, a public link's:
 * someone who reads a shared view uses the software too.
 */
export function AboutButton() {
  const { t } = useLingui();
  return (
    <>
      <Tooltip content={t`About TableurDB`} side="bottom">
        <button
          type="button"
          aria-label={t`About TableurDB`}
          className="ml-auto inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
          onClick={openAbout}
        >
          <Info className="h-4 w-4" aria-hidden />
        </button>
      </Tooltip>
      <AboutDialog />
    </>
  );
}
