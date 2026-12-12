import { BlockList, isIP } from "node:net";
import type { FastifyServerOptions } from "fastify";
import { isPrivateAddress, listed } from "./special-addresses.js";

/**
 * Who may set the client address. With no proxy configured, the TCP peer
 * is the client: a request cannot pick its own address. Otherwise the
 * client is the nearest address that is not one of the proxies named, by
 * address or by range.
 */
export function trustProxy(
  proxies: readonly string[],
): FastifyServerOptions["trustProxy"] {
  return proxies.length === 0 ? false : [...proxies];
}

/** This machine, as a connection that comes from it is seen. */
const HERE = new BlockList();
HERE.addSubnet("127.0.0.0", 8, "ipv4");
HERE.addAddress("::1", "ipv6");

/**
 * Whether a connection comes from a proxy named, over this machine or a
 * private network: what may reach the instance in clear (ADR 0199). One
 * named by a public address is trusted for its client's address alone.
 */
export function nearbyProxy(
  proxies: readonly string[],
): (address: string | undefined) => boolean {
  const named = new BlockList();
  for (const proxy of proxies) {
    const [address = "", bits] = proxy.split("/");
    const type = isIP(address) === 6 ? "ipv6" : "ipv4";
    if (bits === undefined) named.addAddress(address, type);
    else named.addSubnet(address, Number(bits), type);
  }
  return (address) => {
    const family = isIP(address ?? "");
    if (address === undefined || family === 0) return false;
    return (
      listed(named, address, family) &&
      (listed(HERE, address, family) || isPrivateAddress(address, family))
    );
  };
}
