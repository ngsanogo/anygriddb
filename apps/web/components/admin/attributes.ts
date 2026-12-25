import {
  SCIM_ENTERPRISE_FIELDS,
  type ScimEnterpriseField,
  signOnClaimSchema,
  trimEndRun,
} from "@tableurdb/core";
import { useLingui } from "@lingui/react/macro";

/** The fields of SCIM's enterprise extension an attribute may take. */
export const SCIM_FIELDS = SCIM_ENTERPRISE_FIELDS;

/**
 * The key an attribute takes from its name (ADR 0142): its letters and
 * digits, accents dropped, words joined by `_`, at most 40 characters; none
 * when the name does not start with a letter from A to Z.
 */
export function attributeKeyOf(name: string): string | null {
  const words = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]/)
    .filter((word) => word !== "");
  const key = trimEndRun(words.join("_").slice(0, 40), "_");
  return /^[a-z][a-z0-9_]*$/.test(key) ? key : null;
}

/** The field a list's value names, or none for "Not sent". */
export function scimFieldOf(value: string): ScimEnterpriseField | null {
  return SCIM_FIELDS.find((field) => field === value) ?? null;
}

/** The choice, in the list of sources, of a claim sent at sign-in. */
export const SIGN_ON_CLAIM = "claim";

/**
 * What a list of sources shows for an attribute: the field of SCIM it is
 * bound to, the claim's choice, or "" for one set by hand.
 */
export function sourceOf(attribute: {
  scimField: ScimEnterpriseField | null;
  claim: string | null;
}): string {
  return attribute.scimField ?? (attribute.claim === null ? "" : SIGN_ON_CLAIM);
}

/** The claim's name as typed, or none when a provider could not send it. */
export function claimOf(typed: string): string | null {
  const name = signOnClaimSchema.safeParse(typed.trim());
  return name.success ? name.data : null;
}

/** How many bases a sentence names: past them, it counts the others. */
const NAMED = 10;

/** The first names of a list, and how many more there are: never one alone. */
export function firstNamed(names: readonly string[]): {
  first: string[];
  more: number;
} {
  if (names.length <= NAMED + 1) return { first: [...names], more: 0 };
  return { first: names.slice(0, NAMED), more: names.length - NAMED };
}

/** A field of the enterprise extension, as an administrator reads it. */
export function useScimFieldLabel(): (field: ScimEnterpriseField) => string {
  const { t } = useLingui();
  return (field) =>
    field === "department"
      ? t`Department`
      : field === "division"
        ? t`Division`
        : field === "organization"
          ? t`Organization`
          : t`Cost center`;
}
