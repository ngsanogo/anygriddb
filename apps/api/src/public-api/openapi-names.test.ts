import { describe, expect, it } from "vitest";
import { tableIdentifiers } from "./openapi-names.js";

const id = (end: string) => `01a27371-0127-7dce-95d4-${end.padStart(12, "0")}`;
const named = (...names: string[]) => [
  ...tableIdentifiers(
    names.map((name, index) => ({ id: id(String(index)), name })),
  ).values(),
];

describe("tableIdentifiers", () => {
  it("names a table as a program names a type", () => {
    expect(
      named("Purchase orders (€)", "Dépôts", "Main-d'œuvre", "VIP clients"),
    ).toEqual(["PurchaseOrders", "Depots", "MainDOeuvre", "VIPClients"]);
  });

  it("gives a name to a table whose own leaves none", () => {
    expect(named("2026 budget", "顧客", "🙂")).toEqual([
      "Table2026Budget",
      "Table000000000001",
      "Table000000000002",
    ]);
  });

  it("lets neither of two tables of one name take it", () => {
    expect(named("Items", "items!", "Other")).toEqual([
      "Items000000000000",
      "Items000000000001",
      "Other",
    ]);
    // Whatever the other is called.
    const all = named("Items", "items", "Items 000000000000");
    expect(new Set(all.map((name) => name.toLowerCase())).size).toBe(3);
  });

  it("does not depend on the order the tables come in", () => {
    const tables = [
      { id: id("a"), name: "Items" },
      { id: id("b"), name: "items" },
    ];
    const forward = tableIdentifiers(tables);
    const back = tableIdentifiers([...tables].reverse());
    for (const { id: each } of tables)
      expect(back.get(each)).toBe(forward.get(each));
  });
});
