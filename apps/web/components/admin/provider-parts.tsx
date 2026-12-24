/** What the cards of the identity providers share. */
import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";

/**
 * Where a configuration comes from, in words. A hook, so that the words
 * are in the catalog: a `t` handed over as an argument is not read.
 */
export function useSourceLabel() {
  const { t } = useLingui();
  return (source: "database" | "env" | "none"): string => {
    if (source === "database") return t`Configured in this page`;
    if (source === "env") return t`Set in the instance's environment`;
    return t`Not configured`;
  };
}

/**
 * One half of an identity provider's settings: what is typed there, then
 * what it gives back.
 */
export function ProviderStep({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 text-sm font-medium">{title}</legend>
      {children}
    </fieldset>
  );
}
