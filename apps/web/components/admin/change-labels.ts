import { useLingui } from "@lingui/react/macro";

/**
 * The words for what the change trail records. Shared by the trail and an
 * account's page, which lists the same events for one author.
 */
export function useChangeActionLabel(): (action: string) => string {
  const { t } = useLingui();
  const actions: Record<string, string> = {
    insert: t`Creation`,
    update: t({ message: "Edit", context: "an event of the change trail" }),
    delete: t({ message: "Delete", context: "an event of the change trail" }),
    submit: t`Submission`,
    lock: t({ message: "Lock", context: "an event of the change trail" }),
    unlock: t({ message: "Unlock", context: "an event of the change trail" }),
    sign: t`Signature`,
    catalog: t`Structure`,
    export: t`Export`,
    open: t`Opened`,
    purge: t`Purge`,
    access: t`Base opened`,
    transition: t`Step taken`,
  };
  return (action) => actions[action] ?? action;
}
