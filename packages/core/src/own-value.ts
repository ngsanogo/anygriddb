/**
 * What `map` holds under a name someone chose: a field's, a state's, an
 * attribute's, a word of a file. `map[name]` would answer for a name the
 * map does not hold when every object has one: a field may be called
 * `constructor`.
 */
export function ownValue<T>(
  map: Readonly<Record<string, T>> | null | undefined,
  name: string,
): T | undefined {
  return map && Object.hasOwn(map, name) ? map[name] : undefined;
}
