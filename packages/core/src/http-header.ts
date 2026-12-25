import { z } from "zod";
import { ceilingOf } from "./limits";

const HEADER_VALUE = /^[\t\x20-\x7e\x80-\xff]*$/;

/**
 * What a header may hold on the way out: a tab and the printable
 * characters of Latin-1. Anything else (a line end, a space of no width
 * pasted with a key) is refused when it is saved, since no call could
 * carry it.
 */
export function headerValueSchema(maxLength: number) {
  return z.string().max(maxLength).regex(HEADER_VALUE);
}

/** Whether a call can carry `value` in a header. */
export function isHeaderValue(value: string): boolean {
  return HEADER_VALUE.test(value);
}

/** Headers a call may not set: transport, framing, and our own marks. */
const RESERVED_HEADERS =
  /^(host|content-length|content-type|connection|transfer-encoding|te|upgrade|expect|proxy-.*|webhook-(id|timestamp|signature)|x-tableurdb-.*)$/i;

/** Why a call may not set a header of this name: it names none, or the instance sets it itself. */
export function callHeaderRefusal(name: string): "name" | "reserved" | null {
  if (!/^[A-Za-z0-9-]{1,64}$/.test(name)) return "name";
  return RESERVED_HEADERS.test(name) ? "reserved" : null;
}

/** Whether a webhook or an automation may set a header of this name. */
export function isAllowedCallHeader(name: string): boolean {
  return callHeaderRefusal(name) === null;
}

/** How many headers of its own one call may set. */
export const MAX_CALL_HEADERS = ceilingOf("call.headers");
