import { existsSync, realpathSync } from "node:fs";
import { dirname, join, sep } from "node:path";

/** Where a path leads: Node asks leave for that, not for a link to it. */
function whereItLeads(path: string): string {
  return existsSync(path) ? realpathSync(path) : path;
}

/**
 * The only folders a process of this API needs to read to run `entry`: its
 * own code, and the packages it imports, where the installer keeps them
 * (`sample` is one of them), each also where a link to it leads.
 */
function codePaths(entry: string, sample: string): string[] {
  let root = dirname(entry);
  while (!existsSync(join(root, "node_modules")) && dirname(root) !== root) {
    root = dirname(root);
  }
  const modules = join(root, "node_modules");
  const own = [dirname(entry), modules, join(root, "package.json")];
  const paths = new Set([...own, ...own.map(whereItLeads)]);
  const real = realpathSync(join(modules, sample));
  const marker = `${sep}node_modules${sep}`;
  const at = real.indexOf(marker);
  if (at >= 0) paths.add(real.slice(0, at + marker.length - 1));
  return [...paths];
}

/**
 * How Node is started for work the API process must outlive (ADRs 0099,
 * 0203): its permission model on, with leave to read its own code and what
 * is named here, to write where it is named here, and for nothing else (no
 * connection, no process, no thread), and a heap of its own, whose end is
 * the end of that process alone.
 */
export function confinedArgs(input: {
  entry: string;
  /** A package `entry` imports, which says where the installer keeps them. */
  sample: string;
  heapMb: number;
  reads?: readonly string[];
  writes?: readonly string[];
}): string[] {
  const writes = (input.writes ?? []).map(whereItLeads);
  const reads = [
    ...codePaths(input.entry, input.sample),
    ...(input.reads ?? []).map(whereItLeads),
    ...writes,
  ];
  return [
    "--permission",
    ...reads.map((path) => `--allow-fs-read=${path}`),
    ...writes.map((path) => `--allow-fs-write=${path}`),
    `--max-old-space-size=${String(input.heapMb)}`,
  ];
}
