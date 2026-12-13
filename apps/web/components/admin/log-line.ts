import type { RouterOutputs } from "../../lib/trpc";

export type LogLine = RouterOutputs["admin"]["logs"]["lines"][number];
type Failure = NonNullable<LogLine["error"]>;

/** A failure, then what caused it, then what caused that. */
export function failureChain(line: LogLine): Failure[] {
  const chain: Failure[] = [];
  for (let next = line.error; next; next = next.cause) chain.push(next);
  return chain;
}

/** The kind of a failure, its code, and the constraint it ran into. */
export function failureName(failure: Failure): string {
  return [failure.type, failure.code, failure.constraint]
    .filter(Boolean)
    .join(" ");
}

/** Which call or background task it was, and the code it was refused with. */
export function lineContext(line: LogLine): string {
  return [line.procedure ?? line.task, line.code].filter(Boolean).join(" ");
}

/** A line whole, as it is pasted elsewhere: all that the page shows of it. */
export function copiedLine(
  line: LogLine,
  words: { time: string; level: string },
): string {
  const { request, client } = line;
  return [
    words.time,
    words.level,
    line.message,
    lineContext(line),
    request ? `${request.method} ${request.url}` : undefined,
    line.status,
    request?.remoteAddress,
    client ? `${client.kind} ${client.path}` : undefined,
    client?.message,
    client?.stack,
    ...failureChain(line).flatMap((failure) => [
      failureName(failure),
      failure.stack,
    ]),
  ]
    .filter((part) => part !== undefined && part !== "")
    .join("\n");
}
