/**
 * What the browser lets `fetch({ keepalive: true })` and `sendBeacon`
 * carry in flight, together: 64 KiB of body bytes across every pending
 * request from the page. Past it the browser refuses the request before
 * it leaves (a TypeError, not a server answer). Changes that outlive the
 * page (`trpc.ts`) and reports of a failure (`report-failure.ts`) both
 * draw on this one pool.
 */
import { ceilingOf } from "@anygriddb/core";

export const KEEPALIVE_BUDGET_BYTES = ceilingOf("browser.keepalive_bytes");

const flight = { bytes: 0 };
const encoder = new TextEncoder();

/** UTF-8 bytes of a string body (what the browser counts). */
export function bodyBytes(body: string): number {
  return encoder.encode(body).length;
}

/**
 * Reserves `bytes` of the shared budget. Returns false when they would
 * not fit; the caller then sends without keepalive, or not at all.
 */
export function reserveKeepalive(bytes: number): boolean {
  if (
    !Number.isFinite(bytes) ||
    bytes < 0 ||
    flight.bytes + bytes > KEEPALIVE_BUDGET_BYTES
  ) {
    return false;
  }
  flight.bytes += bytes;
  return true;
}

/** Frees what `reserveKeepalive` held once the request has settled. */
export function releaseKeepalive(bytes: number): void {
  flight.bytes = Math.max(0, flight.bytes - bytes);
}

/** Bytes still free in the shared budget (for tests). */
export function keepaliveFree(): number {
  return KEEPALIVE_BUDGET_BYTES - flight.bytes;
}
