import { Button, Input, Label, Loading, SkeletonSections } from "@tableurdb/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useState } from "react";
import { useErrorText } from "../../lib/errors";
import { unreadable } from "../../lib/failed-reads";
import { useNeeds } from "../../lib/form-needs";
import { useSubmitGuard } from "../../lib/submit-guard";
import { trpc, useTRPC } from "../../lib/trpc";
import { ConfirmDialog, Refusal } from "../shell/dialogs";
import { LoadFailed } from "../shell/load-failed";
import { RuledSection } from "../shell/notebook-page";
import { CopyField } from "../shell/copy-field";
import { TokenList } from "./token-list";
import { sayAndReport } from "../../lib/act";

/**
 * Provisioning by an identity provider (SCIM 2.0): its address, the tokens
 * it signs in with, and the groups it keeps.
 */
export function ScimTab() {
  const { t } = useLingui();
  const errorText = useErrorText();
  const api = useTRPC();
  const queryClient = useQueryClient();
  // A secret made once per click: a second, made while the first was on
  // its way, would live with a secret nobody was shown.
  const creating = useSubmitGuard();
  const settings = useQuery(api.admin.scim.settings.queryOptions());
  const [name, setName] = useState("");
  const needs = useNeeds();
  const [fresh, setFresh] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<{ id: string; name: string } | null>(
    null,
  );

  const refresh = () =>
    queryClient.invalidateQueries({
      queryKey: api.admin.scim.settings.queryKey(),
    });

  if (unreadable(settings)) {
    return <LoadFailed error={settings.error} />;
  }
  if (!settings.data)
    return (
      <Loading>
        <SkeletonSections />
      </Loading>
    );
  const { url, tokens: listedTokens, groups } = settings.data;
  return (
    <div className="flex max-w-3xl flex-col gap-4 text-sm">
      <RuledSection
        title={t`SCIM 2.0 provisioning`}
        description={t`Your identity provider (Okta, Microsoft Entra ID, …) creates, changes, and deactivates accounts, and keeps groups. Existing accounts are taken over by their email. Local groups are made under People → Groups. Then give groups a role in each base's settings or in Administration.`}
      >
        <CopyField
          id="scim-url"
          label={t`SCIM address`}
          value={url}
          copyLabel={t`Copy the SCIM address`}
          copied={t`Address copied`}
        />
      </RuledSection>

      <RuledSection
        title={t`Tokens`}
        description={t`A token acts with the rights of the administrator who made it, and stops working if they are no longer an administrator.`}
      >
        <TokenList
          tokens={listedTokens}
          fresh={fresh}
          onFreshSeen={() => setFresh(null)}
          empty={t`No token yet. Create one below and give it to your identity provider, which adds and updates accounts and groups with it.`}
          onRevoke={(token) => setRevoking({ id: token.id, name: token.name })}
        />
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const named = needs.met([
              {
                missing: !name.trim(),
                say: t`Give the token a name.`,
                field: "scim-token-name",
              },
            ]);
            if (!named) return;
            void creating.guard(async () => {
              try {
                const created = await trpc.admin.scim.createToken.mutate({
                  name,
                });
                setFresh(created.token);
                setName("");
                await refresh();
              } catch (cause) {
                sayAndReport(cause, errorText);
              }
            });
          }}
        >
          <div className="flex min-w-60 flex-1 flex-col gap-1">
            <Label htmlFor="scim-token-name">{t`Token name`}</Label>
            <Input
              id="scim-token-name"
              aria-invalid={needs.invalid("scim-token-name")}
              placeholder="Okta"
              maxLength={80}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <Button type="submit" disabled={creating.busy}>
            {t`Create a token`}
          </Button>
          <Refusal text={needs.said} className="mt-0 basis-full" />
        </form>
      </RuledSection>

      <RuledSection title={t`Groups`}>
        {groups.length === 0 ? (
          <p className="text-muted-foreground">{t`No group received yet.`}</p>
        ) : (
          <ul className="divide-y divide-border">
            {groups.map((group) => (
              <li key={group.id} className="flex items-center gap-3 py-1.5">
                <span className="flex-1 font-medium">{group.displayName}</span>
                <span className="text-xs text-muted-foreground">
                  {plural(group.members, {
                    one: `# member`,
                    other: `# members`,
                  })}
                </span>
                <span className="w-24 text-right text-xs text-muted-foreground">
                  {plural(group.bases, { one: `# base`, other: `# bases` })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </RuledSection>

      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(open) => {
          if (!open) setRevoking(null);
        }}
        title={t`Revoke “${{ name: revoking?.name ?? "" }}”?`}
        description={t`The identity provider will no longer be able to provision anything with this token.`}
        confirmLabel={t`Revoke`}
        danger
        onConfirm={async () => {
          if (!revoking) return;
          await trpc.admin.scim.revokeToken.mutate({ tokenId: revoking.id });
          await refresh();
        }}
      />
    </div>
  );
}
