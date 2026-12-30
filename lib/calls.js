// Who calls whom, from the spans: a call is a span whose parent is one of another service, or one that a service answered to
// itself. What sends nothing itself, as a database, is known only by the name that the calling span gives it.

/** The columns that name what was called, each by OpenTelemetry's name for it now and those it had before. */
export const NAMING = {
  peer: ['service.peer.name', 'peer.service'],
  database: ['db.system.name', 'db.system'],
  queue: ['messaging.system'],
  address: ['server.address', 'net.peer.name'],
  port: ['server.port', 'net.peer.port'],
}
/** The columns for the queries, of those that the store has; null when it has none that names anything. Each is asked for as
    two, of which one that isn't there is an empty one. */
export function namingOf(columns) {
  const has = new Set(columns)
  const all = Object.fromEntries(Object.entries(NAMING).flatMap(([what, names]) => {
    const [first = '__unnamed', second = '__unnamed'] = names.map((name) => `span_attributes.${name}`).filter((name) => has.has(name))
    return [[what, first], [`${what}_before`, second]]
  }))
  return Object.entries(all).some(([what, name]) => name !== '__unnamed' && !what.startsWith('port')) ? all : null
}

/** What sends nothing itself is no service, so its id can't be the name of one. */
const outside = (name) => `\n${name}`

/** The map: `services` as lib/services.js has them, the calls that a service answered, and those that name what they called.
    Of a name that a service answered to elsewhere, the calls that nobody answered were to that service as well. */
export function callsOf(services, answered, named = []) {
  const nodes = new Map()
  const node = (id, name, is = 'service') => nodes.get(id) ?? nodes.set(id, { id, name, is, live: false, bad: false }).get(id)
  for (const one of services) if (one.spans) Object.assign(node(one.name, one.name), { live: one.live, bad: !!(one.failed || one.errors) })
  const links = new Map()
  const link = (from, to) => {
    const id = JSON.stringify([from, to])
    if (!links.has(id)) links.set(id, { id, from, to, n: 0, failed: 0, middle: 0, slow: 0, targets: [] })
    return links.get(id)
  }
  for (const { caller, called, n, failed, middle, slow } of answered) {
    for (const name of [caller ?? '', called ?? '']) node(name, name)
    Object.assign(link(caller ?? '', called ?? ''), { n, failed, middle, slow })
  }
  const known = new Map()
  for (const { target, called } of named) if (called !== null) (known.get(target) ?? known.set(target, new Set()).get(target)).add(called)
  for (const { caller, target, is, called, n, failed, middle, slow } of named) {
    if (called !== null) continue
    const [own, ...more] = known.get(target) ?? (nodes.has(target) ? [target] : [])
    const to = own === undefined || more.length ? outside(target) : own
    node(caller ?? '', caller ?? '')
    node(to, target, is || 'address')
    const it = link(caller ?? '', to)
    // How long they took is told by the larger part of them.
    if (n > it.n) Object.assign(it, { middle, slow })
    it.n += n
    it.failed += failed
    it.targets.push(target)
  }
  return { nodes: [...nodes.values()].sort((a, b) => (a.id < b.id ? -1 : 1)), links: [...links.values()].sort((a, b) => (a.id < b.id ? -1 : 1)) }
}
/** Only one service, with those it calls and those that call it. */
export function around({ nodes, links }, id) {
  const own = links.filter((one) => one.from === id || one.to === id)
  const ids = new Set([id, ...own.flatMap((one) => [one.from, one.to])])
  return { nodes: nodes.filter((one) => ids.has(one.id)), links: own }
}
