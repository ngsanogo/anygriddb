import { expect } from "vitest";

/** The code a call throws with, or `ok` when it returns. */
export function outcome(run: () => unknown): string | undefined {
  try {
    run();
    return "ok";
  } catch (error) {
    return (error as { code?: string }).code;
  }
}

/**
 * Each builder takes its input as written, and refuses, by its own code,
 * each table its input names (`tables`, its keys by builder) that cannot
 * be named in SQL.
 */
export function expectTablesChecked<Name extends string>(
  builders: Readonly<Record<Name, (change: object) => unknown>>,
  tables: Readonly<Record<Name, readonly string[]>>,
): void {
  for (const [name, build] of Object.entries<(change: object) => unknown>(
    builders,
  )) {
    expect(
      outcome(() => build({})),
      name,
    ).toBe("ok");
  }
  for (const [name, keys] of Object.entries<readonly string[]>(tables)) {
    for (const key of keys) {
      expect(
        outcome(() => builders[name as Name]({ [key]: 'a"b' })),
        `${name}.${key}`,
      ).toBe("invalid_table_name");
    }
  }
}
