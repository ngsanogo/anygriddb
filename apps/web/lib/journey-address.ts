/**
 * The client address a journey is played from (`e2e/journey.ts`): one of
 * its own, and another each time it is played again. The instance counts
 * sign-ups and sign-ins by address, 20 a minute as shipped (`rate.auth`),
 * and an IPv6 address by its /64: the journeys that shared an address
 * spent that minute together, and came to its end as the pages got faster.
 *
 * An address of the range kept for documentation (RFC 3849), its /64 made
 * from the journey's id and its play.
 */
export function journeyAddress(journeyId: string, play: number): string {
  // 32 bits of the text, as a polynomial kept under 2^53.
  let hash = 0;
  for (const letter of `${journeyId}#${String(play)}`) {
    hash = (hash * 31 + (letter.codePointAt(0) ?? 0)) % 0x1_0000_0000;
  }
  const high = Math.floor(hash / 0x1_0000).toString(16);
  const low = (hash % 0x1_0000).toString(16);
  return `2001:db8:${high}:${low}::1`;
}
