import { Button, Loading } from "@anygriddb/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Users } from "lucide-react";
import { useState } from "react";
import { useErrorText } from "../../lib/errors";
import { useTRPC, trpc } from "../../lib/trpc";
import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useScreenActions } from "./screen-actions";
import { LoadFailed } from "./load-failed";
import { NotebookPage } from "./notebook-page";
import { useInvalidateCatalog } from "./sidebar";

/**
 * One workspace: the bases its reader opens, and its teams. An owner sees
 * who is in it, renames it, moves a base they own into it, and keeps its
 * teams; a member sees the teams they are in.
 */
export function WorkspacePage({ workspaceId }: { workspaceId: string }) {
  const { t } = useLingui();
  const api = useTRPC();
  const query = useQuery(api.catalog.workspace.queryOptions({ workspaceId }));
  const queryClient = useQueryClient();
  const invalidateCatalog = useInvalidateCatalog();
  const navigate = useNavigate();
  const errorText = useErrorText();
  const [error, setError] = useState("");
  const [teamName, setTeamName] = useState("");
  const [rename, setRename] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const workspace = query.data;
  const owner = workspace?.role === "owner";

  // The navigation and the home group bases by workspace and show its
  // name: a change here is read there too.
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: api.catalog.workspace.queryKey({ workspaceId }),
      }),
      invalidateCatalog(),
    ]);

  const run = (action: () => Promise<unknown>) => {
    setError("");
    void action()
      .then(() => refresh())
      .catch((cause: unknown) => setError(errorText(cause)));
  };

  useScreenActions(
    owner
      ? [
          {
            id: "workspace.base",
            label: t`New base in this workspace`,
            icon: Users,
            run: () =>
              void navigate({
                to: "/bases/new",
                search: { workspace: workspaceId },
              }),
          },
        ]
      : [],
  );

  if (!workspace) {
    if (query.isError) return <LoadFailed error={query.error} />;
    return (
      <Loading className="p-8">
        <span className="sr-only">{t`Loading`}</span>
      </Loading>
    );
  }

  const nameOf = (userId: string) =>
    workspace.members.find((member) => member.id === userId)?.displayName ??
    userId;

  return (
    <NotebookPage
      title={workspace.name ?? t`Workspace`}
      description={
        workspace.description ??
        t`Bases live here. A role on a base is what lets someone open it.`
      }
      action={
        owner ? (
          <Button asChild>
            <Link to="/bases/new" search={{ workspace: workspaceId }}>
              {t`New base`}
            </Link>
          </Button>
        ) : null
      }
    >
      {error ? (
        <p className="mt-4 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
      {owner ? (
        <form
          className="mt-6 flex flex-wrap gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const name = (rename ?? "").trim();
            if (!name) return;
            run(() =>
              trpc.catalog.updateWorkspace
                .mutate({ workspaceId, name })
                .then(() => setRename(null)),
            );
          }}
        >
          <label className="sr-only" htmlFor="workspace-name">
            {t`Name of the workspace`}
          </label>
          <input
            id="workspace-name"
            value={rename ?? workspace.name ?? ""}
            maxLength={80}
            onChange={(event) => setRename(event.target.value)}
            placeholder={t`Name of the workspace`}
            className="h-9 min-w-0 flex-1 rounded-md border border-border bg-card px-2"
          />
          <Button
            type="submit"
            variant="outline"
            disabled={rename === null || rename.trim() === ""}
          >
            {t`Rename`}
          </Button>
        </form>
      ) : null}
      <section className="mt-8" aria-label={t`Bases`}>
        <h2 className="border-b border-strong-border pb-2 text-xs font-medium text-muted-foreground">
          {t`Bases`}
        </h2>
        <ul>
          {workspace.bases.map((base) => (
            <li key={base.id} className="border-b border-rule">
              <Link
                to="/b/$baseId"
                params={{ baseId: base.id }}
                className="flex min-h-10 items-center text-sm hover:bg-muted"
              >
                {base.name}
              </Link>
            </li>
          ))}
        </ul>
        {workspace.bases.length === 0 && workspace.otherBases === 0 ? (
          <p className="py-3 text-sm text-muted-foreground">{t`No bases yet.`}</p>
        ) : null}
        {workspace.otherBases > 0 ? (
          <p className="py-3 text-sm text-muted-foreground">
            {plural(workspace.otherBases, {
              one: "# other base here is not open to you.",
              other: "# other bases here are not open to you.",
            })}
          </p>
        ) : null}
      </section>
      {owner ? (
        <section className="mt-8" aria-label={t`Members`}>
          <h2 className="border-b border-strong-border pb-2 text-xs font-medium text-muted-foreground">
            {t`Members`}
          </h2>
          <ul>
            {workspace.members.map((member) => (
              <li
                key={member.id}
                className="flex min-h-10 flex-wrap items-center gap-2 border-b border-rule py-2 text-sm"
              >
                <span className="min-w-0 flex-1 truncate">
                  {member.displayName}
                </span>
                <span className="text-xs text-muted-foreground">
                  {member.role === "owner" ? t`Owner` : t`Member`}
                </span>
                <>
                  <Button
                    variant="outline"
                    className="h-6"
                    onClick={() =>
                      run(() =>
                        trpc.catalog.setWorkspaceMember.mutate({
                          workspaceId,
                          userId: member.id,
                          role: member.role === "owner" ? "member" : "owner",
                        }),
                      )
                    }
                  >
                    {member.role === "owner"
                      ? t`Make a member`
                      : t`Make an owner`}
                  </Button>
                  <Button
                    variant="outline"
                    className="h-6"
                    onClick={() =>
                      run(() =>
                        trpc.catalog.removeWorkspaceMember.mutate({
                          workspaceId,
                          userId: member.id,
                        }),
                      )
                    }
                  >
                    {t`Remove`}
                  </Button>
                </>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">
            {t`Invite someone to a base to add them here. Removing them leaves the roles they already have on those bases, and takes them out of the teams.`}
          </p>
        </section>
      ) : null}
      <section className="mt-8" aria-label={t`Teams`}>
        <h2 className="border-b border-strong-border pb-2 text-xs font-medium text-muted-foreground">
          {t`Teams`}
        </h2>
        <ul>
          {workspace.teams.map((team) => (
            <li key={team.id} className="border-b border-rule py-3 text-sm">
              <p className="font-medium">{team.name}</p>
              <ul className="mt-1">
                {team.members.map((userId) => (
                  <li
                    key={userId}
                    className="flex flex-wrap items-center gap-2 py-1"
                  >
                    <span className="min-w-0 flex-1 truncate">
                      {nameOf(userId)}
                    </span>
                    {owner ? (
                      <Button
                        variant="outline"
                        className="h-6"
                        onClick={() =>
                          run(() =>
                            trpc.catalog.removeTeamMember.mutate({
                              workspaceId,
                              teamId: team.id,
                              userId,
                            }),
                          )
                        }
                      >
                        {t`Remove`}
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
              {owner ? (
                <form
                  className="mt-2 flex flex-wrap gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const data = new FormData(event.currentTarget);
                    const picked = data.get("user");
                    const userId = typeof picked === "string" ? picked : "";
                    if (!userId) return;
                    run(() =>
                      trpc.catalog.addTeamMember.mutate({
                        workspaceId,
                        teamId: team.id,
                        userId,
                      }),
                    );
                  }}
                >
                  <label className="sr-only" htmlFor={`team-${team.id}`}>
                    {t`Add a member to ${{ name: team.name }}`}
                  </label>
                  <select
                    id={`team-${team.id}`}
                    name="user"
                    className="h-9 min-w-0 flex-1 rounded-md border border-border bg-card px-2"
                    defaultValue=""
                  >
                    <option value="">{t`Add a member`}</option>
                    {workspace.members
                      .filter((member) => !team.members.includes(member.id))
                      .map((member) => (
                        <option key={member.id} value={member.id}>
                          {member.displayName}
                        </option>
                      ))}
                  </select>
                  <Button type="submit" variant="outline">
                    {t`Add`}
                  </Button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
        {owner ? (
          <form
            className="mt-3 flex flex-wrap gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const name = teamName.trim();
              if (!name) return;
              run(() =>
                trpc.catalog.createTeam
                  .mutate({ workspaceId, name })
                  .then(() => setTeamName("")),
              );
            }}
          >
            <label className="sr-only" htmlFor="new-team">
              {t`New team`}
            </label>
            <input
              id="new-team"
              value={teamName}
              maxLength={80}
              onChange={(event) => setTeamName(event.target.value)}
              placeholder={t`New team`}
              className="h-9 min-w-0 flex-1 rounded-md border border-border bg-card px-2"
            />
            <Button type="submit" disabled={teamName.trim() === ""}>
              {t`Create the team`}
            </Button>
          </form>
        ) : null}
        <p className="mt-2 text-xs text-muted-foreground">
          {t`A base’s owner gives a team a role from the base’s settings, as for any group. A team reaches only the bases of this workspace.`}
        </p>
      </section>
      {owner ? (
        <div className="mt-8">
          <Button
            variant="outline"
            onClick={() => {
              if (!confirmDelete) {
                setConfirmDelete(true);
                return;
              }
              run(() =>
                trpc.catalog.deleteWorkspace
                  .mutate({ workspaceId })
                  .then(() => navigate({ to: "/" })),
              );
            }}
          >
            {confirmDelete
              ? t`Delete it, and its teams`
              : t`Delete the workspace`}
          </Button>
        </div>
      ) : null}
    </NotebookPage>
  );
}
