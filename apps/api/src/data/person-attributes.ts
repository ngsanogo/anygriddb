/**
 * The attributes an instance knows of a person, and each account's values
 * (ADR 0142): what a rule may name as "the reader's ward". Both are on the
 * change trail, written by whoever gives access, or by the identity
 * provider: at each provisioning for an attribute bound to a field of
 * SCIM's enterprise extension, at each sign-in for one bound to a claim
 * (ADR 0234).
 */
import {
  AppError,
  attributeKeySchema,
  ceilingOf,
  attributeValueSchema,
  claimValues,
  filterAttributes,
  type FilterGroup,
  labelSchema,
  NO_ENTERPRISE,
  SCIM_ENTERPRISE_FIELDS,
  type ScimEnterprise,
  type ScimEnterpriseField,
  ownValue,
  reasonSchema,
  signOnClaimSchema,
} from "@tableurdb/core";
import type { Database } from "@tableurdb/db";
import { sql } from "kysely";
import { z } from "zod";
import { sqlArray } from "../auth/delegated.js";
import { holderOf, liveAttribution } from "./attributions.js";
import { withAudit, type AuditTx } from "./audit-context.js";
import { liveBase, liveTable } from "./live.js";
import { fieldRowsOf } from "./made-roles.js";
import { violatedUnique } from "./pg-error.js";

/** The most values an account holds of one attribute: two wards, three sites. */
const MAX_VALUES = ceilingOf("account.attribute_values");

const valuesSchema = z
  .array(attributeValueSchema)
  .max(MAX_VALUES)
  .refine((values) => new Set(values).size === values.length)
  .refine((values) => values.join("").length <= 4_000);

export const attributeInputSchema = z
  .object({
    key: attributeKeySchema,
    label: labelSchema.pipe(z.string().max(60)),
    scimField: z.enum(SCIM_ENTERPRISE_FIELDS).nullable(),
    /** The claim a sign-in gives it from: an ID token's, an assertion's. */
    claim: signOnClaimSchema.nullable(),
  })
  .strict()
  // One source at most: the provider's provisioning, or its sign-in.
  .refine((input) => input.scimField === null || input.claim === null);

export const accountAttributesInputSchema = z
  .object({
    userId: z.uuid(),
    /** Each attribute's values; an empty list takes them away. */
    values: z.record(attributeKeySchema, valuesSchema),
    /** Why, when the values are the administrator's own (ADR 0143). */
    reason: reasonSchema.optional(),
  })
  .strict();

export type PersonAttribute = {
  key: string;
  label: string;
  scimField: ScimEnterpriseField | null;
  claim: string | null;
  /** How many accounts hold a value of it. */
  holders: number;
};

/** The catalogue, by label. */
export async function listAttributes(db: Database): Promise<PersonAttribute[]> {
  const rows = await db
    .selectFrom("personAttributes as p")
    .select([
      "p.key",
      "p.label",
      "p.scimField",
      "p.claim",
      sql<number>`(select count(*)::int from account_attributes a where a.key = p.key)`.as(
        "holders",
      ),
    ])
    .orderBy(sql`lower(p.label)`)
    .execute();
  return rows.map((row) => ({
    key: row.key,
    label: row.label,
    scimField: (row.scimField as ScimEnterpriseField | null) ?? null,
    claim: row.claim,
    holders: row.holders,
  }));
}

function rethrowTaken(error: unknown): never {
  const taken = violatedUnique(error);
  if (taken === undefined) throw error;
  throw new AppError(
    taken === "person_attributes_scim_once"
      ? "attribute_field_taken"
      : "attribute_exists",
  );
}

/** Adds an attribute to the catalogue. */
export async function createAttribute(
  db: Database,
  actorId: string,
  input: z.infer<typeof attributeInputSchema>,
): Promise<void> {
  try {
    await withAudit(db, { userId: actorId, source: "web" }, (tx) =>
      tx
        .insertInto("personAttributes")
        .values({
          key: input.key,
          label: input.label,
          scimField: input.scimField,
          claim: input.claim,
          createdBy: actorId,
        })
        .execute(),
    );
  } catch (error) {
    rethrowTaken(error);
  }
}

/**
 * Renames an attribute, or binds it to another field of SCIM, to a claim of
 * the sign-in, or to neither.
 */
export async function updateAttribute(
  db: Database,
  actorId: string,
  input: z.infer<typeof attributeInputSchema>,
): Promise<void> {
  try {
    const updated = await withAudit(
      db,
      { userId: actorId, source: "web" },
      (tx) =>
        tx
          .updateTable("personAttributes")
          .set({
            label: input.label,
            scimField: input.scimField,
            claim: input.claim,
          })
          .where("key", "=", input.key)
          .executeTakeFirst(),
    );
    if (updated.numUpdatedRows === 0n) throw new AppError("unknown_attribute");
  } catch (error) {
    rethrowTaken(error);
  }
}

/**
 * Takes an attribute out of the catalogue, with every account's values of
 * it: a condition that names it keeps no row from then on. Returns its label,
 * which nothing else says any more.
 */
export async function removeAttribute(
  db: Database,
  actorId: string,
  key: string,
): Promise<string> {
  const removed = await withAudit(
    db,
    { userId: actorId, source: "web" },
    (tx) =>
      tx
        .deleteFrom("personAttributes")
        .where("key", "=", key)
        .returning("label")
        .executeTakeFirst(),
  );
  if (!removed) throw new AppError("unknown_attribute");
  return removed.label;
}

/** One account's values, by attribute. */
export async function accountAttributes(
  db: Pick<Database, "selectFrom">,
  userId: string,
): Promise<Record<string, string[]>> {
  const rows = await db
    .selectFrom("accountAttributes")
    .select(["key", "values"])
    .where("userId", "=", userId)
    .execute();
  return Object.fromEntries(rows.map((row) => [row.key, row.values]));
}

/** Writes one account's values of some attributes; an empty list removes them. */
async function writeValues(
  tx: AuditTx,
  actorId: string,
  userId: string,
  values: Readonly<Record<string, readonly string[]>>,
): Promise<void> {
  for (const [key, list] of Object.entries(values)) {
    if (list.length === 0) {
      await tx
        .deleteFrom("accountAttributes")
        .where("userId", "=", userId)
        .where("key", "=", key)
        .execute();
      continue;
    }
    await tx
      .insertInto("accountAttributes")
      .values({
        userId,
        key,
        values: sqlArray(list, "text"),
        updatedBy: actorId,
      })
      .onConflict((conflict) =>
        conflict.columns(["userId", "key"]).doUpdateSet({
          values: sqlArray(list, "text"),
          updatedBy: actorId,
          updatedAt: sql`now()`,
        }),
      )
      .execute();
  }
}

/**
 * Sets an account's values, as whoever gives access sets them. An
 * attribute the identity provider keeps is its own to change
 * (`attribute_provisioned`): one bound to a field of SCIM for an account
 * it provisions, one bound to a claim for an account it signs in. One the
 * catalogue does not hold is refused. Returns the attributes whose values changed, with
 * their labels: only those change what the account reaches.
 */
export async function setAccountAttributes(
  db: Database,
  actorId: string,
  input: z.infer<typeof accountAttributesInputSchema>,
): Promise<Array<{ key: string; label: string }>> {
  const keys = Object.keys(input.values);
  if (keys.length === 0) return [];
  const audit = {
    userId: actorId,
    source: "web" as const,
    reason: input.reason,
  };
  return withAudit(db, audit, async (tx) => {
    const account = await tx
      .selectFrom("users")
      .select(["id", "scimUserName"])
      .where("id", "=", input.userId)
      .executeTakeFirst();
    if (!account) throw new AppError("unknown_account");
    const known = await tx
      .selectFrom("personAttributes")
      .select(["key", "label", "scimField", "claim"])
      .where("key", "in", keys)
      .execute();
    if (known.length !== keys.length) throw new AppError("unknown_attribute");
    if (
      account.scimUserName !== null &&
      known.some((attribute) => attribute.scimField !== null)
    ) {
      throw new AppError("attribute_provisioned");
    }
    if (
      known.some((attribute) => attribute.claim !== null) &&
      (await signedInByClaims(tx, input.userId))
    ) {
      throw new AppError("attribute_provisioned");
    }
    const held = await accountAttributes(tx, input.userId);
    const changed = known.filter(
      ({ key }) =>
        !sameValues(
          ownValue(held, key) ?? [],
          ownValue(input.values, key) ?? [],
        ),
    );
    await writeValues(
      tx,
      actorId,
      input.userId,
      Object.fromEntries(
        changed.map(({ key }) => [key, ownValue(input.values, key) ?? []]),
      ),
    );
    return changed.map(({ key, label }) => ({ key, label }));
  });
}

function sameValues(
  before: readonly string[],
  next: readonly string[],
): boolean {
  return (
    before.length === next.length &&
    before.every((value, index) => value === next[index])
  );
}

/**
 * The live bases with a rule naming one of these attributes, by name: those
 * whose rows, or a field's rows (ADR 0145), it opens or closes. With an
 * account, only where such a rule reaches it, by a role on a table of its
 * own or of one of its groups: what a change of its values opens or closes
 * (ADR 0143).
 */
export async function basesRuledBy(
  db: Pick<Database, "selectFrom">,
  keys: readonly string[],
  userId?: string,
): Promise<Array<{ id: string; name: string }>> {
  if (keys.length === 0) return [];
  let ruled = db
    .selectFrom("attributions as a")
    .innerJoin("dataTables", "dataTables.id", "a.scopeId")
    .innerJoin("bases", "bases.id", "dataTables.baseId")
    .select(["bases.id", "bases.name", "a.rowFilter", "a.fieldAccess"])
    .where("a.scope", "=", "table")
    .where((eb) =>
      eb.or([
        eb("a.rowFilter", "is not", null),
        eb("a.fieldAccess", "is not", null),
      ]),
    )
    .where(liveAttribution)
    .where(liveTable())
    .where(liveBase());
  if (userId !== undefined) ruled = ruled.where((eb) => holderOf(eb, userId));
  const rows = await ruled.orderBy(sql`lower(bases.name)`).execute();
  const named = new Set(keys);
  return [
    ...new Map(
      rows
        .filter((row) =>
          [
            ...(row.rowFilter ? [row.rowFilter as FilterGroup] : []),
            ...Object.values(fieldRowsOf(row.fieldAccess) ?? {}),
          ].some((rows) =>
            filterAttributes(rows).some((key) => named.has(key)),
          ),
        )
        .map(({ id, name }) => [id, { id, name }]),
    ).values(),
  ];
}

/** The attributes bound to a field of SCIM's enterprise extension. */
async function boundAttributes(
  db: Pick<Database, "selectFrom">,
): Promise<Array<{ key: string; field: ScimEnterpriseField }>> {
  const rows = await db
    .selectFrom("personAttributes")
    .select(["key", "scimField"])
    .where("scimField", "is not", null)
    .execute();
  return rows.flatMap((row) =>
    row.scimField === null
      ? []
      : [{ key: row.key, field: row.scimField as ScimEnterpriseField }],
  );
}

/**
 * Each account's enterprise fields as the instance keeps them: the first
 * value of the attribute bound to each, none where no attribute is.
 */
export async function enterpriseOf(
  db: Pick<Database, "selectFrom">,
  userIds: readonly string[],
): Promise<Map<string, ScimEnterprise>> {
  const found = new Map<string, ScimEnterprise>();
  const bound = await boundAttributes(db);
  if (userIds.length === 0 || bound.length === 0) return found;
  const rows = await db
    .selectFrom("accountAttributes")
    .select(["userId", "key", "values"])
    .where("userId", "in", [...userIds])
    .where(
      "key",
      "in",
      bound.map((attribute) => attribute.key),
    )
    .execute();
  const fieldOf = new Map(
    bound.map((attribute) => [attribute.key, attribute.field]),
  );
  for (const row of rows) {
    const field = fieldOf.get(row.key);
    if (!field) continue;
    found.set(row.userId, {
      ...(found.get(row.userId) ?? NO_ENTERPRISE),
      [field]: row.values[0] ?? null,
    });
  }
  return found;
}

/**
 * The values the identity provider sends for the attributes bound to a
 * field of SCIM's enterprise extension, at each provisioning of an account:
 * a field it no longer sends takes the value away. Only what changed is
 * written, so the trail says what the provider changed.
 */
export async function provisionAttributes(
  tx: AuditTx,
  actorId: string,
  userId: string,
  enterprise: ScimEnterprise,
): Promise<void> {
  const bound = await boundAttributes(tx);
  if (bound.length === 0) return;
  await writeSaid(
    tx,
    actorId,
    userId,
    bound.map(({ key, field }) => {
      const sent = enterprise[field];
      return [key, sent === null ? [] : [sent]];
    }),
  );
}

/**
 * Writes, of what an identity provider says of an account's attributes,
 * what differs from what the account holds: the trail then says what the
 * provider changed, and nothing when it says the same again. Returns how
 * many attributes changed.
 */
async function writeSaid(
  tx: AuditTx,
  actorId: string,
  userId: string,
  said: ReadonlyArray<readonly [key: string, values: string[]]>,
): Promise<number> {
  const held = await accountAttributes(tx, userId);
  const changed = said.filter(
    ([key, values]) => !sameValues(ownValue(held, key) ?? [], values),
  );
  if (changed.length > 0) {
    await writeValues(tx, actorId, userId, Object.fromEntries(changed));
  }
  return changed.length;
}

/** The providers whose sign-in says something of a person: not GitHub's. */
const CLAIM_PROVIDERS = ["oidc", "saml"] as const;

/** Whether a provider that sends claims signs this account in. */
async function signedInByClaims(
  db: Pick<Database, "selectFrom">,
  userId: string,
): Promise<boolean> {
  const bound = await db
    .selectFrom("ssoIdentities")
    .select("userId")
    .where("userId", "=", userId)
    .where("provider", "in", CLAIM_PROVIDERS)
    .limit(1)
    .executeTakeFirst();
  return bound !== undefined;
}

/**
 * The values the identity provider says at a sign-in, for the attributes
 * bound to a claim (ADR 0234): `said` gives what it sent under a name,
 * `undefined` for nothing. A claim it did not send takes the value away,
 * as a field SCIM no longer sends does: what the account reaches is what
 * the provider says now. Only what changed is written, by the account
 * itself, so the trail says what its sign-in changed. Returns how many
 * attributes changed.
 */
export async function signOnAttributes(
  db: Database,
  userId: string,
  said: (claim: string) => unknown,
): Promise<number> {
  const bound = await db
    .selectFrom("personAttributes")
    .select(["key", "claim"])
    .where("claim", "is not", null)
    .execute();
  if (bound.length === 0) return 0;
  return withAudit(db, { userId, source: "sso" }, (tx) =>
    writeSaid(
      tx,
      userId,
      userId,
      // In one order whatever the provider's: a list it shuffles between
      // two sign-ins changes nothing.
      bound.map(({ key, claim }) => [
        key,
        claim === null ? [] : claimValues(said(claim)).sort(),
      ]),
    ),
  );
}

/** The attributes a rule may name, for whoever sets one: keys and labels. */
export async function attributeChoices(
  db: Pick<Database, "selectFrom">,
): Promise<Array<{ key: string; label: string }>> {
  return db
    .selectFrom("personAttributes")
    .select(["key", "label"])
    .orderBy(sql`lower(label)`)
    .execute();
}

/** Refuses a rule that names an attribute the catalogue does not hold. */
export async function assertKnownAttributes(
  db: Pick<Database, "selectFrom">,
  keys: readonly string[],
): Promise<void> {
  if (keys.length === 0) return;
  const known = await db
    .selectFrom("personAttributes")
    .select("key")
    .where("key", "in", [...keys])
    .execute();
  if (known.length !== new Set(keys).size) {
    throw new AppError("unknown_attribute");
  }
}
