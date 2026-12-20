import { describe, expect, it } from "vitest";
import type { CatalogColumn } from "../../lib/types";
import { isEditableLink, linkRefusal, pastedLinks } from "./grid-links";

const link = (
  kind: string,
  direction: string,
  more: Partial<CatalogColumn> = {},
) =>
  ({
    name: "link",
    fieldType: `relation_${kind}`,
    relation: { kind, direction, targetTableId: "t2" },
    ...more,
  }) as unknown as CatalogColumn;
const to = (...ids: string[]) => ids.map((id) => ({ id, label: id }));
const copied = (value: unknown, linkedTable?: string) => ({
  fieldType: "relation_many_to_many",
  value,
  ...(linkedTable ? { linkedTable } : {}),
});

describe("isEditableLink", () => {
  it("is a link the reader may change", () => {
    expect(isEditableLink(link("many_to_many", "forward"))).toBe(true);
    expect(
      isEditableLink(link("many_to_many", "forward", { access: "read" })),
    ).toBe(false);
    expect(isEditableLink({ relation: null } as never)).toBe(false);
  });
});

describe("linkRefusal", () => {
  it("lets a link be emptied, and one whose rows are shared be copied", () => {
    for (const [kind, direction] of [
      ["many_to_many", "forward"],
      ["many_to_many", "inverse"],
      ["one_to_many", "forward"],
      ["one_to_many", "inverse"],
    ] as const) {
      const refusal = (after: ReturnType<typeof to>) =>
        linkRefusal(link(kind, direction), to("a"), after, false);
      expect(refusal([])).toBeNull();
      expect(refusal(to("b"))).toBe(
        kind === "one_to_many" && direction === "inverse" ? "exclusive" : null,
      );
    }
  });

  it("says why a link keeps its rows", () => {
    const many = to(...Array.from({ length: 501 }, (_, n) => `r${String(n)}`));
    const open = link("many_to_many", "forward");
    expect(linkRefusal(open, many, [], false)).toBe("many");
    expect(linkRefusal(open, [], many, false)).toBe("many");
    expect(
      linkRefusal(link("one_to_many", "forward"), [], to("a", "b"), false),
    ).toBe("one");
    expect(linkRefusal(link("one_to_many", "inverse"), to("a"), [], true)).toBe(
      "inCell",
    );
    expect(
      linkRefusal(
        link("many_to_many", "forward", { access: "read" }),
        to("a"),
        [],
        false,
      ),
    ).toBe("readOnly");
  });
});

describe("pastedLinks", () => {
  const open = link("many_to_many", "forward");

  it("takes the rows of a link to the same table, or none", () => {
    expect(pastedLinks(copied(to("a", "b"), "t2"), open, [], false)).toEqual(
      to("a", "b"),
    );
    expect(pastedLinks(copied([], "t2"), open, to("a"), false)).toEqual([]);
  });

  it("refuses a text, and the rows of another table", () => {
    expect(pastedLinks(undefined, open, [], false)).toBe("inCell");
    expect(pastedLinks(copied("Ada"), open, [], false)).toBe("inCell");
    expect(pastedLinks(copied(to("a"), "t3"), open, [], false)).toBe(
      "elsewhere",
    );
  });
});
