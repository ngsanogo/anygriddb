import { describe, expect, it } from "vitest";
import type { CatalogColumn, CatalogTable } from "../../lib/types";
import { apiBody, apiMethods, apiOffers } from "./api-offers";

function column(partial: Partial<CatalogColumn>): CatalogColumn {
  return {
    name: "name",
    fieldType: "text",
    kind: "text",
    config: {},
    access: "write",
    insertable: true,
    isUnique: false,
    relation: null,
    ...partial,
  } as CatalogColumn;
}

const table = (
  columns: CatalogColumn[],
  external: CatalogTable["external"] = null,
) => ({ id: "t1", columns, external }) as CatalogTable;

const client = (
  writes: Partial<Record<"update" | "insert" | "delete", boolean>>,
) =>
  ({
    writes: { update: false, insert: false, delete: false, ...writes },
  }) as CatalogTable["external"];

const NAME = column({});
const CODE = column({ name: "code", isUnique: true });
const SEEN = column({ name: "seen", access: "read", insertable: false });
const TOTAL = column({ name: "total", fieldType: "formula" });

describe("apiOffers", () => {
  it("offers an editor every call, a write by key where a field holds each value once", () => {
    expect(apiMethods(apiOffers(table([NAME, CODE]), "editor"))).toEqual([
      "list",
      "get",
      "changes",
      "create",
      "update",
      "save",
      "delete",
    ]);
    expect(apiMethods(apiOffers(table([NAME]), "editor"))).not.toContain(
      "save",
    );
    // One it may not write finds no row.
    const kept = column({ ...CODE, access: "read", insertable: false });
    expect(apiOffers(table([NAME, kept]), "editor").key).toBeUndefined();
  });

  it("offers who only reads no write, and says so of each field", () => {
    for (const role of ["viewer", "commenter"] as const) {
      const offers = apiOffers(table([NAME, CODE]), role);
      expect(apiMethods(offers)).toEqual(["list", "get", "changes"]);
      expect(offers.writing(NAME)).toBe("no");
    }
    expect(apiMethods(apiOffers(table([NAME]), null))).toEqual([
      "list",
      "get",
      "changes",
    ]);
  });

  it("says which fields a write takes: not one a rule keeps, nor a computed one", () => {
    const offers = apiOffers(table([NAME, SEEN, TOTAL]), "owner");
    expect([NAME, SEEN, TOTAL].map(offers.writing)).toEqual([
      "yes",
      "no",
      "computed",
    ]);
    expect(offers.added).toEqual([NAME]);
  });

  it("offers a client's table the writes its administrator opened, and never its changes", () => {
    const first = column({ access: "read", insertable: true });
    const added = apiOffers(table([first], client({ insert: true })), "owner");
    expect(apiMethods(added)).toEqual(["list", "get", "create"]);
    expect(added.writing(first)).toBe("yes");
    expect(
      apiMethods(apiOffers(table([SEEN], client({ delete: true })), "owner")),
    ).toEqual(["list", "get", "delete"]);
    expect(
      apiMethods(
        apiOffers(
          table([CODE], client({ insert: true, update: true })),
          "owner",
        ),
      ),
    ).toEqual(["list", "get", "create", "update"]);
  });
});

describe("apiBody", () => {
  it("starts each write from a body it takes", () => {
    const five = ["a", "b", "c", "d", "e"].map((name) => column({ name }));
    const offers = apiOffers(table([...five, CODE]), "editor");
    const fields = { a: "Text", b: "Text", c: "Text", d: "Text" };
    expect(apiBody("create", offers, "Text")).toEqual({
      records: [{ fields }],
      typecast: true,
    });
    expect(apiBody("update", offers, "Text")).toEqual({
      records: [{ id: "…", fields }],
      typecast: true,
    });
    // The key is named, and given its value in the record.
    expect(apiBody("save", offers, "Text")).toEqual({
      key: "code",
      records: [{ fields: { ...fields, code: "Text" } }],
      typecast: true,
    });
  });

  it("gives a new row what it must have, and no name of a file or a row that is not there", () => {
    const scan = column({
      name: "scan",
      fieldType: "attachment",
      kind: "files",
    });
    const due = column({ name: "due", required: true });
    const offers = apiOffers(
      table([
        scan,
        ...["a", "b", "c", "d"].map((name) => column({ name })),
        due,
      ]),
      "editor",
    );
    const given = (method: "create" | "update") =>
      Object.keys(
        (apiBody(method, offers, "Text").records as [{ fields: object }])[0]
          .fields,
      );
    expect(given("create")).toEqual(["due", "a", "b", "c"]);
    expect(given("update")).toEqual(["a", "b", "c", "d"]);
  });
});
