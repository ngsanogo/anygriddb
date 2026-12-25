import { isRedirectAddress, redirectAddresses } from "@tableurdb/core";
import {
  Button,
  Input,
  Label,
  Loading,
  SkeletonRows,
  TableScroll,
  Textarea,
} from "@tableurdb/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLingui } from "@lingui/react/macro";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { useErrorText } from "../../lib/errors";
import { unreadable } from "../../lib/failed-reads";
import { useNeeds } from "../../lib/form-needs";
import { useSubmitGuard } from "../../lib/submit-guard";
import { trpc, useTRPC } from "../../lib/trpc";
import { useWhen } from "../../lib/i18n";
import { ConfirmDialog, Refusal } from "../shell/dialogs";
import { LoadFailed } from "../shell/load-failed";
import { RuledSection } from "../shell/notebook-page";
import { adminCell, AdminTableHead } from "./admin-list";
import { CopyField } from "../shell/copy-field";
import { sayAndReport } from "../../lib/act";

/**
 * Applications that ask a person for access (ADR 0094): an administrator
 * registers each one with its redirect URIs; the secret is shown once.
 */
export function OauthClientsTab() {
  const { t } = useLingui();
  const date = useWhen().instant;
  const errorText = useErrorText();
  const api = useTRPC();
  const queryClient = useQueryClient();
  // A secret made once per click: a second, made while the first was on
  // its way, would live with a secret nobody was shown.
  const creating = useSubmitGuard();
  const listed = useQuery(api.admin.oauthClients.list.queryOptions());
  const [name, setName] = useState("");
  const [typed, setTyped] = useState("");
  const needs = useNeeds();
  const [fresh, setFresh] = useState<{
    clientId: string;
    clientSecret: string;
  } | null>(null);
  const [revoking, setRevoking] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const refresh = () =>
    queryClient.invalidateQueries({
      queryKey: api.admin.oauthClients.list.queryKey(),
    });

  if (unreadable(listed)) {
    return <LoadFailed error={listed.error} />;
  }
  if (!listed.data)
    return (
      <Loading>
        <SkeletonRows />
      </Loading>
    );

  const live = listed.data.filter((client) => !client.revokedAt);
  const gone = listed.data.filter((client) => client.revokedAt);

  return (
    <div className="flex max-w-3xl flex-col gap-4 text-sm">
      <RuledSection
        title={t`Applications`}
        description={t`An application asks a person for access to bases they choose, then calls the API and MCP with a token. Register it here with the addresses it may send the person back to.`}
      >
        {fresh ? (
          <div className="flex flex-col gap-2 rounded border border-rule bg-muted/30 p-3">
            <p className="font-medium">
              {t`Copy the client id and secret now. The secret is shown once.`}
            </p>
            <CopyField
              id="oauth-fresh-id"
              label={t`Client id`}
              value={fresh.clientId}
              copyLabel={t`Copy the client id`}
              copied={t`Client id copied`}
            />
            <CopyField
              id="oauth-fresh-secret"
              label={t`Client secret`}
              value={fresh.clientSecret}
              copyLabel={t`Copy the client secret`}
              copied={t`Client secret copied`}
            />
            <Button
              reads
              size="sm"
              variant="outline"
              className="self-start"
              onClick={() => setFresh(null)}
            >
              {t`Done`}
            </Button>
          </div>
        ) : null}

        {live.length === 0 ? (
          <p className="text-muted-foreground">
            {t`No application yet. Register one below.`}
          </p>
        ) : (
          <TableScroll label={t`Applications`}>
            <table className="w-full text-left text-xs">
              <AdminTableHead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className={adminCell("font-medium")}>{t`Name`}</th>
                  <th className={adminCell("font-medium")}>{t`Client id`}</th>
                  <th
                    className={adminCell("font-medium")}
                  >{t`Redirect URIs`}</th>
                  <th className={adminCell("font-medium")}>{t`Created`}</th>
                  <th className={adminCell()} />
                </tr>
              </AdminTableHead>
              <tbody>
                {live.map((client) => (
                  <tr key={client.id} className="border-t border-border">
                    <td className={adminCell("font-medium")}>{client.name}</td>
                    <td className={adminCell("font-mono text-micro break-all")}>
                      {client.clientId}
                    </td>
                    <td className={adminCell("break-all")}>
                      {client.redirectUris.map((uri) => (
                        <span key={uri} className="block">
                          {uri}
                        </span>
                      ))}
                    </td>
                    <td className={adminCell("whitespace-nowrap")}>
                      {date(client.createdAt)}
                    </td>
                    <td className={adminCell("text-right")}>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={t`Revoke ${{ name: client.name }}`}
                        onClick={() =>
                          setRevoking({ id: client.id, name: client.name })
                        }
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        )}

        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const redirectUris = redirectAddresses(typed);
            const wrong = redirectUris.find((uri) => !isRedirectAddress(uri));
            const ready = needs.met([
              {
                missing: !name.trim(),
                say: t`Give the application a name.`,
                field: "oauth-client-name",
              },
              {
                missing: redirectUris.length === 0,
                say: t`Give the address it comes back to.`,
                field: "oauth-redirect",
              },
              {
                missing: wrong !== undefined,
                say: t`${{ address: wrong ?? "" }} cannot be used: an address starts with https://, or http:// on this machine (127.0.0.1, localhost), and holds no #, no account and no backslash.`,
                field: "oauth-redirect",
              },
            ]);
            if (!ready) return;
            void creating.guard(async () => {
              try {
                const created = await trpc.admin.oauthClients.create.mutate({
                  name: name.trim(),
                  redirectUris,
                });
                setFresh({
                  clientId: created.clientId,
                  clientSecret: created.clientSecret,
                });
                setName("");
                setTyped("");
                await refresh();
              } catch (cause) {
                sayAndReport(cause, errorText);
              }
            });
          }}
        >
          <div className="flex flex-col items-start gap-3">
            <div className="flex w-full flex-col gap-1">
              <Label htmlFor="oauth-client-name">{t`Name`}</Label>
              <Input
                id="oauth-client-name"
                aria-invalid={needs.invalid("oauth-client-name")}
                maxLength={100}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div className="flex w-full flex-col gap-1">
              <Label htmlFor="oauth-redirect">{t`Redirect URIs`}</Label>
              <Textarea
                id="oauth-redirect"
                aria-describedby="oauth-redirect-help"
                aria-invalid={needs.invalid("oauth-redirect")}
                placeholder="https://app.example.org/callback"
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
              />
              <p
                id="oauth-redirect-help"
                className="text-xs text-muted-foreground"
              >
                {t`One per line, as the application sends it. HTTPS, or http on 127.0.0.1 / localhost for development.`}
              </p>
            </div>
            <Refusal text={needs.said} className="mt-0" />
            <Button type="submit" disabled={creating.busy}>
              {t`Register`}
            </Button>
          </div>
        </form>
      </RuledSection>

      {gone.length > 0 ? (
        <RuledSection title={t`Revoked`}>
          <ul className="divide-y divide-border text-xs text-muted-foreground">
            {gone.map((client) => (
              <li key={client.id} className="flex gap-3 py-1.5">
                <span className="font-medium text-foreground">
                  {client.name}
                </span>
                <span className="font-mono">{client.clientId}</span>
                <span className="ml-auto">{date(client.revokedAt)}</span>
              </li>
            ))}
          </ul>
        </RuledSection>
      ) : null}

      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(open) => {
          if (!open) setRevoking(null);
        }}
        title={t`Revoke “${{ name: revoking?.name ?? "" }}”?`}
        description={t`The application can no longer get new tokens. Tokens it already holds stop working.`}
        confirmLabel={t`Revoke`}
        danger
        onConfirm={async () => {
          if (!revoking) return;
          await trpc.admin.oauthClients.revoke.mutate({
            clientId: revoking.id,
          });
          await refresh();
        }}
      />
    </div>
  );
}
