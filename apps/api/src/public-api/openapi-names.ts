import { pascalName } from "@anygriddb/core";

/**
 * What each table is called in the document: the start of its schemas' and
 * its operations' names, which a generator turns into those of a program's
 * types and functions. It comes from the table's name, so that a program
 * reads as the base does.
 *
 * Two tables whose names come to the same one (`Items` and `items!`) both
 * take the end of their id: were the first to keep the short name, removing
 * it would hand that name to the other, and a program written again would
 * write to another table without a word.
 */
export function tableIdentifiers(
  tables: ReadonlyArray<{ id: string; name: string }>,
): Map<string, string> {
  const tail = (id: string) => id.replace(/-/g, "").slice(-12);
  const wanted = tables.map((table) => {
    const name = pascalName(table.name);
    // No type's name starts with a digit, and a name of another alphabet
    // leaves nothing to start from.
    if (name === "") return { ...table, name: `Table${tail(table.id)}` };
    return { ...table, name: /^[0-9]/.test(name) ? `Table${name}` : name };
  });
  // Generators write one file a schema: names that differ by their capitals
  // alone are one file on some systems.
  const asked = new Map<string, number>();
  for (const { name } of wanted) {
    const key = name.toLowerCase();
    asked.set(key, (asked.get(key) ?? 0) + 1);
  }
  const taken = new Set<string>();
  return new Map(
    wanted.map(({ id, name }) => {
      let given = asked.get(name.toLowerCase()) === 1 ? name : name + tail(id);
      while (taken.has(given.toLowerCase())) given += tail(id);
      taken.add(given.toLowerCase());
      return [id, given];
    }),
  );
}
