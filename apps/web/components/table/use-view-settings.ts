import { applyViewConfigPatch, ownValue } from "@tableurdb/core";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import { useErrorText } from "../../lib/errors";
import { trpc, useTRPC } from "../../lib/trpc";
import type { Grant, ViewConfig, ViewItem } from "../../lib/types";
import { canEditView } from "./table-rights";
import { saveQueue, withoutSaved } from "./view-patch";
import type { ViewPatch } from "./view-toolbar";
import { sayAndReport } from "../../lib/act";

/** A view whose settings are as stored. */
const NOTHING: ViewPatch = {};

/**
 * A view's settings as the page shows them: what is stored, under what the
 * person changed and is not stored yet. A change shows at once and is
 * saved behind it; on a view the person may not change, it stays theirs
 * for as long as the table is open, through the other views and back.
 */
export function useViewSettings(input: {
  tableId: string;
  view: ViewItem | undefined;
  role: Grant | null;
}) {
  const { tableId, view, role } = input;
  const api = useTRPC();
  const queryClient = useQueryClient();
  const errorText = useErrorText();

  const editable = canEditView(view, role, true);

  // Unsaved changes by view. One whose changes are stored starts clean
  // when it is opened again; one that is only read keeps its reader's.
  const [locals, setLocals] = useState<Readonly<Record<string, ViewPatch>>>({});
  const [shown, setShown] = useState({ id: view?.id, editable });
  if (shown.id !== view?.id || shown.editable !== editable) {
    setShown({ id: view?.id, editable });
    if (shown.id && shown.editable) {
      setLocals({ ...locals, [shown.id]: NOTHING });
    }
  }
  const local = (view && ownValue(locals, view.id)) ?? NOTHING;
  const config: ViewConfig = useMemo(
    () => applyViewConfigPatch(view?.config ?? {}, local) as ViewConfig,
    [view?.config, local],
  );

  // A view's saves go one after another, and a setting is shown as kept
  // locally until its own save is stored: a quicker second change of the
  // same setting is neither undone nor saved first. A change waiting for
  // the save before it has not gone: leaving the page then asks first.
  const [queueSave] = useState(saveQueue);
  const patch = useCallback(
    async (change: ViewPatch) => {
      if (!view) return;
      const viewId = view.id;
      const settle = (next: (current: ViewPatch) => ViewPatch) =>
        setLocals((current) => ({
          ...current,
          [viewId]: next(ownValue(current, viewId) ?? NOTHING),
        }));
      settle((current) => ({ ...current, ...change }));
      if (!editable) return;
      await queueSave(async () => {
        try {
          await trpc.catalog.updateView.mutate({ viewId, patch: change });
          await queryClient.invalidateQueries({
            queryKey: api.catalog.views.queryKey({ tableId }),
          });
          settle((current) => withoutSaved(current, change));
        } catch (cause) {
          sayAndReport(cause, errorText);
        }
      });
    },
    [view, editable, queryClient, api, tableId, errorText, queueSave],
  );

  /** What the page shows of a view beyond what is stored, by its id. */
  const localOf = (viewId: string): ViewPatch =>
    ownValue(locals, viewId) ?? NOTHING;

  return { config, local, localOf, editable, patch };
}
