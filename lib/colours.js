// The colour of each service, the same wherever services are told apart. plugin.css has the colours themselves, for dark and
// for light.
export const COLOURS = 10

/** A number that follows from a name alone, spread evenly. */
function numberOf(name) {
  let n = 0x811c9dc5
  for (const byte of new TextEncoder().encode(name)) n = Math.imul(n ^ byte, 0x01000193)
  n ^= n >>> 15
  n = Math.imul(n, 0x2c1b3c6d)
  return (n ^ (n >>> 12)) >>> 0
}
/** The colours of services that are seen together, by their names. One has the colour that follows from its name, so it is
    the same another day and on another page. Where two would have the same one, the later by its name takes the next that is
    free, as long as there is one. */
export function coloursOf(services) {
  const all = new Map()
  const taken = new Set()
  const rest = []
  const give = (name, n) => (taken.add(n), all.set(name, `var(--tel-service-${n})`))
  for (const name of [...new Set(services)].sort()) {
    const n = numberOf(name) % COLOURS
    if (taken.has(n)) rest.push([name, n])
    else give(name, n)
  }
  for (const [name, n] of rest) {
    const free = Array.from({ length: COLOURS }, (_, k) => (n + k) % COLOURS).find((one) => !taken.has(one))
    give(name, free ?? n)
  }
  return all
}
