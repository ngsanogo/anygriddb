import { Button, Label, Select } from "@tableurdb/ui";
import { useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { trpc } from "../../lib/trpc";
import type { CatalogBase } from "../../lib/types";
import { useWorkspaces } from "../../lib/workspaces";
import { ConfirmDialog } from "../shell/dialogs";
import { LoadFailed } from "../shell/load-failed";
import { RuledSection } from "../shell/notebook-page";
import { useInvalidateCatalog } from "../shell/sidebar";

/**
 * Moves a base to another workspace: an owner of the base, into one they
 * own too. Drawn only when there is somewhere to move it.
 */
export function BaseWorkspace({ base }: { base: CatalogBase }) {
  const { t } = useLingui();
  const invalidate = useInvalidateCatalog();
  const list = useWorkspaces();
  const workspaces = list.data ?? [];
  const [picked, setPicked] = useState("");
  const [asking, setAsking] = useState(false);
  const others = workspaces.filter(
    (space) => space.role === "owner" && space.id !== base.workspaceId,
  );
  const target = others.find((space) => space.id === picked) ?? others[0];
  const nameOf = (name: string | null) => name ?? t`Workspace`;
  if (list.isError && !list.data) {
    return (
      <RuledSection
        title={t`Workspace`}
        description={
          base.workspaceName
            ? t`This base is in ${{ name: base.workspaceName }}. You can move it to another workspace you own.`
            : t`You can move this base to another workspace you own.`
        }
      >
        <LoadFailed error={list.error} part />
      </RuledSection>
    );
  }
  if (!target) return null;

  return (
    <RuledSection
      title={t`Workspace`}
      description={
        base.workspaceName
          ? t`This base is in ${{ name: base.workspaceName }}. You can move it to another workspace you own.`
          : t`You can move this base to another workspace you own.`
      }
    >
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setAsking(true);
        }}
      >
        <div className="flex min-w-60 flex-1 flex-col gap-1">
          <Label htmlFor="base-workspace">{t`Move to`}</Label>
          <Select
            id="base-workspace"
            value={target.id}
            onChange={(event) => setPicked(event.target.value)}
          >
            {others.map((space) => (
              <option key={space.id} value={space.id}>
                {nameOf(space.name)}
              </option>
            ))}
          </Select>
        </div>
        <Button type="submit">{t`Move the base`}</Button>
      </form>
      {asking ? (
        <ConfirmDialog
          open
          onOpenChange={setAsking}
          title={t`Move ${{ base: base.name }} to ${{ name: nameOf(target.name) }}?`}
          description={t`The teams of the workspace it leaves lose their roles on it and on its tables. Its members and the instance’s groups keep theirs, and its members join the other workspace.`}
          confirmLabel={t`Move the base`}
          onConfirm={async () => {
            await trpc.catalog.moveBase.mutate({
              baseId: base.id,
              workspaceId: target.id,
            });
            await invalidate();
          }}
        />
      ) : null}
    </RuledSection>
  );
}
