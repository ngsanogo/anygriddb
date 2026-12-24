import { NAME_CHARS } from "@tableurdb/core";
import { Button, Select, Tooltip } from "@tableurdb/ui";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { useErrorText } from "../../lib/errors";
import { trpc } from "../../lib/trpc";
import { ConfirmDialog, PromptDialog } from "./dialogs";
import { RuledSection } from "./notebook-page";
import type { ChangeWorkspace, WorkspaceRead } from "./workspace-members";
import { sayAndReport } from "../../lib/act";

type Team = WorkspaceRead["teams"][number];

/** A workspace's teams: an owner keeps them, a member sees their own. */
export function WorkspaceTeams(props: {
  workspace: WorkspaceRead;
  change: ChangeWorkspace;
}) {
  const { t } = useLingui();
  const { workspace, change } = props;
  const workspaceId = workspace.id;
  const owner = workspace.role === "owner";
  const [dialog, setDialog] = useState<
    { kind: "create" } | { kind: "rename" | "delete"; team: Team } | null
  >(null);
  const close = (open: boolean) => {
    if (!open) setDialog(null);
  };

  return (
    <RuledSection
      title={t`Teams`}
      description={t`A base’s owner gives a team a role from the base’s settings, as for any group. A team reaches only the bases of this workspace.`}
    >
      {workspace.teams.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t`No team yet.`}</p>
      ) : (
        <ul className="divide-y divide-border">
          {workspace.teams.map((team) => (
            <li key={team.id} className="py-3 text-sm">
              <div className="flex items-center gap-1">
                <h3 className="min-w-0 flex-1 truncate font-medium">
                  {team.name}
                </h3>
                {owner ? (
                  <>
                    <Tooltip
                      content={t`Rename the team ${{ name: team.name }}`}
                    >
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={t`Rename the team ${{ name: team.name }}`}
                        onClick={() => setDialog({ kind: "rename", team })}
                      >
                        <Pencil className="h-4 w-4" aria-hidden />
                      </Button>
                    </Tooltip>
                    <Tooltip
                      content={t`Delete the team ${{ name: team.name }}`}
                    >
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={t`Delete the team ${{ name: team.name }}`}
                        onClick={() => setDialog({ kind: "delete", team })}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </Button>
                    </Tooltip>
                  </>
                ) : null}
              </div>
              <TeamMembers workspace={workspace} team={team} change={change} />
            </li>
          ))}
        </ul>
      )}
      {owner ? (
        <div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setDialog({ kind: "create" })}
          >
            <Plus className="h-4 w-4" aria-hidden />
            {t`New team`}
          </Button>
        </div>
      ) : null}
      {dialog?.kind === "create" ? (
        <PromptDialog
          open
          onOpenChange={close}
          title={t`New team`}
          label={t`Name of the team`}
          submitLabel={t`Create the team`}
          maxLength={NAME_CHARS}
          onSubmit={(name) =>
            change(() => trpc.catalog.createTeam.mutate({ workspaceId, name }))
          }
        />
      ) : null}
      {dialog?.kind === "rename" ? (
        <PromptDialog
          open
          onOpenChange={close}
          title={t`Rename the team`}
          label={t`Name of the team`}
          maxLength={NAME_CHARS}
          initial={dialog.team.name}
          onSubmit={(name) =>
            change(() =>
              trpc.catalog.updateTeam.mutate({
                workspaceId,
                teamId: dialog.team.id,
                name,
              }),
            )
          }
        />
      ) : null}
      {dialog?.kind === "delete" ? (
        <ConfirmDialog
          open
          danger
          onOpenChange={close}
          title={t`Delete the team ${{ name: dialog.team.name }}?`}
          description={t`Its members lose at once the roles it gave them on bases and tables. The roles of their own stay.`}
          confirmLabel={t`Delete the team`}
          onConfirm={() =>
            change(() =>
              trpc.catalog.deleteTeam.mutate({
                workspaceId,
                teamId: dialog.team.id,
              }),
            )
          }
        />
      ) : null}
    </RuledSection>
  );
}

/** Who is in one team; an owner of the workspace adds and takes out. */
function TeamMembers(props: {
  workspace: WorkspaceRead;
  team: Team;
  change: ChangeWorkspace;
}) {
  const { t } = useLingui();
  const errorText = useErrorText();
  const { workspace, team, change } = props;
  const owner = workspace.role === "owner";
  const [picked, setPicked] = useState("");
  const [leaving, setLeaving] = useState<{ id: string; name: string } | null>(
    null,
  );
  const outside = workspace.members.filter(
    (member) => !team.members.includes(member.id),
  );
  // Whoever left the workspace meanwhile is no longer a choice.
  const chosen = outside.some((member) => member.id === picked) ? picked : "";
  const run = (action: () => Promise<unknown>) =>
    change(action).catch((cause: unknown) => sayAndReport(cause, errorText));
  const seat = { workspaceId: workspace.id, teamId: team.id };

  return (
    <>
      {team.members.length > 0 ? (
        <ul className="mt-1 flex flex-wrap gap-1.5">
          {workspace.members
            .filter((member) => team.members.includes(member.id))
            .map((member) => (
              <li
                key={member.id}
                className="flex min-h-7 max-w-full items-center gap-1 rounded-sm bg-muted px-2 text-xs"
              >
                <span className="truncate">{member.displayName}</span>
                {owner ? (
                  <button
                    type="button"
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm hover:bg-card focus-visible:outline-2 focus-visible:outline-ring"
                    aria-label={t`Take ${{ name: member.displayName }} out of ${{ team: team.name }}`}
                    onClick={() =>
                      setLeaving({ id: member.id, name: member.displayName })
                    }
                  >
                    <X className="h-3.5 w-3.5" aria-hidden />
                  </button>
                ) : null}
              </li>
            ))}
        </ul>
      ) : (
        <p className="mt-1 text-xs text-muted-foreground">
          {t`Nobody is in it yet.`}
        </p>
      )}
      {owner && outside.length > 0 ? (
        <form
          className="mt-2 flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!chosen) return;
            void run(() =>
              trpc.catalog.addTeamMember.mutate({ ...seat, userId: chosen }),
            );
          }}
        >
          <Select
            aria-label={t`Add a member to ${{ name: team.name }}`}
            className="w-60 max-w-full"
            value={chosen}
            onChange={(event) => setPicked(event.target.value)}
          >
            <option value="">{t`Add a member`}</option>
            {outside.map((member) => (
              <option key={member.id} value={member.id}>
                {member.displayName}
              </option>
            ))}
          </Select>
          <Button type="submit" size="sm" variant="outline" disabled={!chosen}>
            {t`Add`}
          </Button>
        </form>
      ) : null}
      {leaving ? (
        <ConfirmDialog
          open
          danger
          onOpenChange={(open) => !open && setLeaving(null)}
          title={t`Take ${{ name: leaving.name }} out of ${{ team: team.name }}?`}
          description={t`They lose at once the roles it gives them on bases and tables. Their other roles stay.`}
          confirmLabel={t`Take out`}
          onConfirm={() =>
            change(() =>
              trpc.catalog.removeTeamMember.mutate({
                ...seat,
                userId: leaving.id,
              }),
            )
          }
        />
      ) : null}
    </>
  );
}
