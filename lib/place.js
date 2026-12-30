// Where the services stand on the map, and how the lines run between them. Who calls stands at the left of what it calls. On a
// narrow screen each has a row of its own, who calls above, and the lines run at their left. A place once given is kept: what is
// new finds one beside what stands there.

/** Room between the columns, between two in a column, between two without calls, between blocks, and between the lines beside
    the rows of a narrow screen. */
const GAP = { along: 104, across: 20, beside: 14, block: 56, head: 30, lane: 14 }
/** So large all of it is shown at most. */
export const MOST = 1.15
export const PAD = 24
/** At less than half its size the name of a service can't be read. */
const READ = 0.5

const middle = (all) => {
  const sorted = all.toSorted((a, b) => a - b)
  const half = sorted.length >> 1
  return !sorted.length ? NaN : sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2
}

/** What hangs together, the largest first, and all that has no line to another. */
function partsOf(ids, links) {
  const top = new Map(ids.map((id) => [id, id]))
  const find = (id) => {
    while (top.get(id) !== id) id = top.get(id)
    return id
  }
  for (const { from, to } of links) top.set(find(from), find(to))
  const parts = [...Map.groupBy(ids, find).values()]
  return { linked: parts.filter((one) => one.length > 1).sort((a, b) => b.length - a.length), loose: parts.filter((one) => one.length === 1).flat() }
}

/** Who calls before what it calls, as far as there is no circle. */
function orderOf(ids, links) {
  const to = new Map(ids.map((id) => [id, []]))
  const into = new Map(ids.map((id) => [id, 0]))
  for (const link of links) to.get(link.from).push(link.to), into.set(link.to, into.get(link.to) + 1)
  // One begins at those that nobody calls, then at those that call more than they are called.
  const starts = ids.toSorted((a, b) => Math.sign(into.get(a)) - Math.sign(into.get(b)) || into.get(a) - to.get(a).length - (into.get(b) - to.get(b).length))
  const order = []
  const seen = new Set()
  const walk = (id) => {
    seen.add(id)
    for (const next of to.get(id).toReversed()) if (!seen.has(next)) walk(next)
    order.push(id)
  }
  for (const id of starts.toReversed()) if (!into.get(id) && !seen.has(id)) walk(id)
  for (const id of starts) if (!seen.has(id)) walk(id)
  return { order: order.reverse(), to, into }
}
/** Columns by the longest way to each, of at most so many. The line that closes a circle is passed over. */
function columnsOf(ids, links, limit) {
  const { order, to, into } = orderOf(ids, links)
  const rank = new Map(order.map((id, n) => [id, n]))
  const column = new Map(ids.map((id) => [id, 0]))
  const after = (id) => to.get(id).filter((next) => rank.get(next) > rank.get(id))
  const rows = []
  for (const id of order) {
    let own = column.get(id)
    while (rows[own] >= limit) own++
    rows[own] = (rows[own] ?? 0) + 1
    column.set(id, own)
    for (const next of after(id)) column.set(next, Math.max(column.get(next), own + 1))
  }
  // Who is called by nobody stands right before what it calls.
  for (const id of ids) {
    const next = after(id)
    const own = next.length && !into.get(id) ? Math.min(...next.map((one) => column.get(one))) - 1 : column.get(id)
    if (own === column.get(id) || rows[own] >= limit) continue
    rows[column.get(id)]--
    rows[own]++
    column.set(id, own)
  }
  return column
}
/** The same in only so many columns, all equally full: who calls still tends to stand at the left, but some stand above each
    other that call each other. */
function fewer(column, many) {
  const all = [...column.keys()].sort((a, b) => column.get(a) - column.get(b))
  const rows = Math.ceil(all.length / many)
  return new Map(all.map((id, n) => [id, Math.floor(n / rows)]))
}

/** One part, laid out by itself: in each column those that are linked stand beside each other, with room for the lines that
    pass if there is any. Gives the middle of each across the way, and its column. */
function part(ids, links, column, size, gap, room = true) {
  const spot = (id, size) => ({ id, size, near: [[], []], place: 0, at: 0 })
  const spots = new Map(ids.map((id) => [id, spot(id, size)]))
  const columns = Array.from({ length: Math.max(...column.values()) + 1 }, () => [])
  for (const id of ids) columns[column.get(id)].push(spots.get(id))
  for (const { from, to } of links) {
    const [a, b] = column.get(from) <= column.get(to) ? [from, to] : [to, from]
    let last = spots.get(a)
    for (let n = column.get(a) + 1; n <= column.get(b); n++) {
      const next = n === column.get(b) ? spots.get(b) : spot(null, 2)
      if (!next.id) columns[n].push(next)
      last.near[1].push(next)
      next.near[0].push(last)
      last = next
    }
  }
  const number = (all) => all.forEach((one, n) => (one.place = n))
  columns.forEach(number)
  for (let sweep = 0; sweep < 12; sweep++) {
    const back = sweep % 2
    for (const all of back ? columns.toReversed() : columns) {
      for (const one of all) if (one.near[back].length) one.place = middle(one.near[back].map((other) => other.place))
      all.sort((a, b) => a.place - b.place)
      number(all)
    }
  }
  // Each wants to stand beside its neighbours. Those that would stand on each other share the middle of what they want. The
  // last turn goes from left to right, so that what is called by one alone stands right beside it.
  const offsets = columns.map((all) => {
    let top = 0
    return all.map((one) => {
      const offset = top
      one.at = top + one.size / 2
      if (room || one.id !== null) top += one.size + (one.id === null ? gap / 2 : gap)
      return offset
    })
  })
  for (let sweep = 0; sweep < 17; sweep++) {
    for (const [n, all] of sweep % 2 ? [...columns.entries()].toReversed() : columns.entries()) {
      const runs = []
      all.forEach((one, k) => {
        const near = one.near.flat()
        const wants = (near.length ? middle(near.map((other) => other.at)) : one.at) - one.size / 2 - offsets[n][k]
        let run = { from: k, sum: wants, count: 1 }
        while (runs.length && runs.at(-1).sum / runs.at(-1).count > run.sum / run.count) {
          const last = runs.pop()
          run = { from: last.from, sum: last.sum + run.sum, count: last.count + run.count }
        }
        runs.push(run)
      })
      for (const { from, sum, count } of runs) for (let k = from; k < from + count; k++) all[k].at = sum / count + offsets[n][k] + all[k].size / 2
    }
  }
  const least = Math.min(...ids.map((id) => spots.get(id).at)) - size / 2
  const most = Math.max(...ids.map((id) => spots.get(id).at)) + size / 2
  return { at: new Map(ids.map((id) => [id, { column: column.get(id), at: spots.get(id).at - least }])), columns: columns.length, across: most - least }
}

/** All anew, as large as it can be seen in the room there is. `size` is that of each service. */
function anew(ids, links, { width, height, upright, size }) {
  const { linked, loose } = partsOf(ids, links)
  if (upright) return rows(linked, loose, links, size)
  const limit = Math.max(1, Math.floor((height - 2 * PAD + GAP.across) / (size.h + GAP.across)), Math.ceil(Math.sqrt(ids.length)))
  /** So many columns show so many services the largest. */
  const largest = (n) => {
    const scale = (columns) => Math.min(width / (columns * (size.w + GAP.along)), height / (Math.ceil(n / columns) * (size.h + GAP.across)))
    return Array.from({ length: n }, (_, k) => k + 1).reduce((best, one) => (scale(one) > scale(best) ? one : best))
  }
  const block = (own, dense) => {
    const inside = new Set(own)
    const among = links.filter((one) => one.from !== one.to && inside.has(one.from))
    let column = columnsOf(own, among, limit)
    // One that would be too wide need not be laid out first.
    dense ||= width / ((Math.max(...column.values()) + 1) * (size.w + GAP.along)) < READ
    if (dense) column = fewer(column, largest(own.length))
    const is = part(own, among, column, size.h, GAP.across, !dense)
    const at = [...is.at].map(([id, { column, at }]) => [id, { x: column * (size.w + GAP.along), y: at - size.h / 2 }])
    return { at, w: is.columns * (size.w + GAP.along) - GAP.along, h: is.across }
  }
  const looseIn = (columns) => ({
    head: true,
    at: loose.map((id, n) => [id, { x: (n % columns) * (size.w + GAP.beside), y: GAP.head + Math.floor(n / columns) * (size.h + GAP.beside) }]),
    w: Math.min(columns, loose.length) * (size.w + GAP.beside) - GAP.beside,
    h: GAP.head + Math.ceil(loose.length / columns) * (size.h + GAP.beside) - GAP.beside,
  })
  /** The blocks below each other, and beside them the next ones as soon as they would be higher than `most`. */
  const stacked = (all, most) => {
    const places = []
    let [x, y, w, h] = [0, 0, 0, 0]
    for (const block of all) {
      if (y && y + block.h > most) (x = w + GAP.block * 1.5), (y = 0)
      places.push([block, x, y])
      w = Math.max(w, x + block.w)
      y += block.h + GAP.block
      h = Math.max(h, y - GAP.block)
    }
    return { places, scale: Math.min(MOST, width / (w + 2 * PAD), height / (h + 2 * PAD)) }
  }
  let best = null
  const arrange = (blocks) => {
    for (let columns = 1; columns <= Math.max(1, Math.min(loose.length, 16)); columns++) {
      const all = loose.length ? [...blocks, looseIn(columns)] : blocks
      const tall = all.reduce((sum, one) => sum + one.h + GAP.block, 0)
      for (let stacks = 1; stacks <= Math.min(8, all.length); stacks++) {
        const one = stacked(all, stacks === 1 ? Infinity : Math.max(...all.map((block) => block.h), (tall / stacks) * 1.05))
        // Only what is seen larger is worth more columns.
        if (!best || one.scale > best.scale + 0.01) best = one
      }
    }
  }
  arrange(linked.map((own) => block(own, false)))
  if (best.scale < READ) arrange(linked.map((own) => block(own, true)))
  const at = new Map()
  let head = null
  for (const [block, x, y] of best?.places ?? []) {
    if (block.head) head = { x, y: y + 16 }
    for (const [id, one] of block.at) at.set(id, { x: x + one.x, y: y + one.y })
  }
  return { at, head, loose: new Set(loose), upright, size }
}

/** On a narrow screen: one below the other. */
function rows(linked, loose, links, size) {
  const at = new Map()
  let y = 0
  for (const own of linked) {
    const inside = new Set(own)
    for (const id of orderOf(own, links.filter((one) => one.from !== one.to && inside.has(one.from))).order) at.set(id, { x: 0, y }), (y += size.h + GAP.beside)
    y += GAP.beside * 2
  }
  const head = loose.length ? { x: 0, y: y + 16 } : null
  if (at.size && head) head.y += GAP.beside
  loose.forEach((id, n) => at.set(id, { x: 0, y: head.y - 16 + GAP.head + n * (size.h + GAP.beside) }))
  return { at, head, loose: new Set(loose), upright: true, size }
}
/** Beside which rows the lines run: those of one that calls many share a way, and so do those to one that many call. Each way
    has a lane that no other needs there, the shorter ones nearer to the rows. */
function lanesOf(links, at, size) {
  const count = (end) => Map.groupBy(links.filter((one) => one.from !== one.to), (one) => one[end])
  const [out, into] = [count('from'), count('to')]
  const shared = Map.groupBy(links.filter((one) => one.from !== one.to && at.has(one.from) && at.has(one.to)), (one) => (out.get(one.from).length >= into.get(one.to).length ? `from ${one.from}` : `to ${one.to}`))
  const ways = [...shared.values()].map((all) => {
    const rows = all.flatMap((one) => [at.get(one.from).y, at.get(one.to).y])
    return { all, from: Math.min(...rows), to: Math.max(...rows) }
  }).sort((a, b) => a.to - a.from - (b.to - b.from) || a.from - b.from)
  const lanes = []
  const of = new Map()
  for (const way of ways) {
    let n = lanes.findIndex((lane) => lane.every((other) => other.to < way.from || other.from > way.to))
    if (n < 0) n = lanes.push([]) - 1
    lanes[n].push(way)
    for (const one of way.all) of.set(one.id, n)
  }
  // However many there are, all together leave the rows most of the room.
  const step = Math.min(GAP.lane, (size.w * 0.6) / Math.max(1, lanes.length))
  return { of: (id) => 20 + of.get(id) * step, wide: lanes.length && 20 + lanes.length * step }
}

/** The places of all. With `before` nobody who has one is moved, and the new ones stand beside those they are linked to. */
export function placesOf({ nodes, links }, room, before = null) {
  const ids = nodes.map((one) => one.id)
  if (!before?.at.size) return anew(ids, links, room)
  const { size } = before
  const places = { ...before, at: new Map(before.at), loose: new Set(before.loose) }
  const linked = new Set(links.filter((one) => one.from !== one.to).flatMap((one) => [one.from, one.to]))
  // One that calls or is called for the first time leaves those that don't.
  for (const id of linked) if (places.loose.delete(id)) places.at.delete(id)
  const step = size.w + GAP.along
  const free = (one) => [...places.at.values()].every((other) => Math.abs(other.x - one.x) >= size.w || Math.abs(other.y - one.y) >= size.h + GAP.beside)
  let fresh = ids.filter((id) => !places.at.has(id))
  const near = (id, end, other) => links.filter((one) => one[end] === id && one[other] !== id && places.at.has(one[other])).map((one) => places.at.get(one[other]))
  const beside = (id) => near(id, 'to', 'from').length + near(id, 'from', 'to').length
  while (fresh.length) {
    // First the one that has the most to stand beside.
    const id = fresh.toSorted((a, b) => beside(b) - beside(a))[0]
    fresh = fresh.filter((one) => one !== id)
    const spots = [...places.at.values()]
    const below = Math.max(...spots.map((one) => one.y), -size.h) + size.h
    if (!linked.has(id)) {
      const own = [...places.loose].flatMap((one) => places.at.get(one) ?? [])
      if (!own.length) places.head = { x: Math.min(...spots.map((one) => one.x)), y: below + GAP.block / 2 + 16 }
      const place = own.length ? { x: Math.min(...own.map((one) => one.x)), y: Math.max(...own.map((one) => one.y)) + size.h + GAP.beside } : { x: places.head.x, y: places.head.y - 16 + GAP.head }
      while (!free(place)) place.y += size.h + GAP.beside
      places.at.set(id, place)
      places.loose.add(id)
      continue
    }
    const [callers, called] = [near(id, 'to', 'from'), near(id, 'from', 'to')]
    if (places.upright || !(callers.length + called.length)) {
      places.at.set(id, { x: Math.min(...spots.map((one) => one.x)), y: below + (places.upright ? GAP.beside : GAP.block) })
      continue
    }
    const wants = callers.length ? Math.max(...callers.map((one) => one.x)) + step : Math.min(...called.map((one) => one.x)) - step
    // A column that is there is taken before one is begun beside it.
    const x = spots.map((one) => one.x).find((x) => Math.abs(x - wants) < step / 2) ?? wants
    const ideal = middle([...callers, ...called].map((one) => one.y))
    for (let n = 0; !places.at.has(id); n++) {
      const found = [ideal + n * 5, ideal - n * 5].map((y) => ({ x, y })).find(free)
      if (found) places.at.set(id, found)
    }
  }
  return places
}
/** The box around all places, and the lines beside them. */
export function boundsOf({ at, head, size, upright }, links) {
  const all = [...at.values()]
  if (!all.length) return { x: 0, y: 0, w: 0, h: 0 }
  const [x, y] = [Math.min(...all.map((one) => one.x)), Math.min(...all.map((one) => one.y), head ? head.y - 16 : Infinity)]
  const beside = upright ? lanesOf(links, at, size).wide : 0
  return { x: x - beside, y, w: Math.max(...all.map((one) => one.x)) + size.w - x + beside, h: Math.max(...all.map((one) => one.y)) + size.h - y }
}

/** How far a line keeps from a service it passes, and from the next line. */
const [AWAY, LINES] = [10, 9]
/** How the lines run, by the places alone: from the end of one to the beginning of the other, and past those between them
    through the nearest gap. One that goes back, as in a circle, runs a little beside the one that goes there. */
export function waysOf(links, { at, upright, size }) {
  if (upright) {
    const lanes = lanesOf(links, at, size)
    return new Map(links.filter((one) => at.has(one.from) && at.has(one.to)).map((one) => [one.id, one.from === one.to ? loop(at.get(one.from), size) : down(at.get(one.from), at.get(one.to), lanes.of(one.id), size)]))
  }
  const columns = [...Map.groupBy(at.values(), (one) => one.x)].map(([x, all]) => ({ x, taken: all.map((one) => one.y).sort((a, b) => a - b) })).sort((a, b) => a.x - b.x)
  /** A line crosses only whole boxes between the facing sides and within its reach in height.
      Where columns overlap there is no room to turn between them, so cross them in one gap. */
  const between = (start, end) => {
    const left = Math.min(start.x, end.x), right = Math.max(start.x, end.x)
    const top = Math.min(start.y, end.y) - AWAY, bottom = Math.max(start.y, end.y) + AWAY
    const spans = []
    for (const { x, taken } of columns) {
      if (x <= left || x + size.w >= right || !taken.some((y) => y < bottom && y + size.h > top)) continue
      const last = spans.at(-1)
      if (last && x <= last.right) {
        last.right = x + size.w
        last.taken = last.taken.concat(taken).sort((a, b) => a - b)
      } else spans.push({ x, right: x + size.w, taken })
    }
    return spans
  }
  /** Between which edges a line may pass a column that is nearest to where it wants to. */
  const gapAt = ({ taken }, wants) => {
    let best = null
    for (let n = 0; n <= taken.length; n++) {
      const [low, top] = [n ? taken[n - 1] + size.h + AWAY : -Infinity, n < taken.length ? taken[n] - AWAY : Infinity]
      if (top < low) continue
      const y = Math.min(top, Math.max(low, wants))
      if (!best || Math.abs(y - wants) < Math.abs(best.y - wants)) best = { n, low, top, y }
    }
    return best ?? { n: -1, low: wants, top: wants, y: wants }
  }
  const passing = new Map()
  const ways = links.flatMap((link) => {
    const [from, to] = [at.get(link.from), at.get(link.to)]
    if (!from || !to) return []
    if (link.from === link.to) return [{ link, own: from }]
    const back = from.x > to.x + 1
    const same = Math.abs(from.x - to.x) <= 1
    const aside = size.h / 2 + (back ? size.h / 4 : 0)
    const start = { x: from.x + (back ? 0 : size.w), y: from.y + aside }
    const end = { x: to.x + (back || same ? size.w : 0), y: to.y + aside }
    const spans = between(start, end)
    if (back) spans.reverse()
    const through = spans.map((column) => {
      const { x, right } = column
      const wants = start.y + (((x + right) / 2 - start.x) / (end.x - start.x)) * (end.y - start.y)
      const gap = gapAt(column, wants)
      const pass = { x, right, wants, goes: end.y + start.y, ...gap }
      const key = `${x} ${right} ${gap.n}`
      passing.get(key)?.push(pass) ?? passing.set(key, [pass])
      return pass
    })
    return [{ link, start, end, back, same, through }]
  })
  // Those that share a gap run beside each other in it, in the order in which they come.
  for (const all of passing.values()) {
    if (all.length < 2) continue
    all.sort((x, y) => x.wants - y.wants || x.goes - y.goes)
    const { low, top } = all[0]
    const step = Math.min(LINES, (top - low) / (all.length - 1))
    const first = Math.min(top - step * (all.length - 1), Math.max(low, middle(all.map((one) => one.y)) - (step * (all.length - 1)) / 2))
    all.forEach((one, n) => (one.y = first + n * step))
  }
  return new Map(ways.map((way) => [way.link.id, way.own ? loop(way.own, size) : bent(way)]))
}
/** The bends of a line as `[from, one handle, the other, to]`; `end` is its tip, and `way` where it points to. */
function bent({ start, end, back, same, through }) {
  const turn = back ? -1 : 1
  const stops = [start, ...through.flatMap(({ x, right, y }) => (back ? [{ x: right, y }, { x, y }] : [{ x, y }, { x: right, y }])), end]
  const bends = stops.slice(1).map((to, n) => {
    const from = stops[n]
    const bend = same ? 48 : Math.abs(to.x - from.x) / 2
    return [[from.x, from.y], [from.x + turn * bend, from.y], [to.x + (same ? bend : -turn * bend), to.y], [to.x, to.y]]
  })
  return { bends, end: [end.x, end.y], way: [same ? -1 : turn, 0] }
}
/** A line beside the rows: out at the left of who calls, along its lane, and in at the left of who is called. */
function down(from, to, lane, { h }) {
  const [x, a, b] = [from.x - lane, from.y + h * 0.7, to.y + h * 0.4]
  const turn = Math.sign(b - a)
  const round = Math.min(10, Math.abs(b - a) / 2)
  const straight = (from, to) => [from, from, to, to]
  const [out, low, high, into] = [[x + round, a], [x, a + turn * round], [x, b - turn * round], [x + round, b]]
  return { bends: [straight([from.x, a], out), [out, [x, a], [x, a], low], straight(low, high), [high, [x, b], [x, b], into], straight(into, [to.x, b])], end: [to.x, b], way: [1, 0] }
}
/** The line of a service that calls itself: a small loop over its upper right corner. */
function loop({ x, y }, { w }) {
  const [from, to] = [[x + w - 38, y], [x + w - 16, y]]
  return { bends: [[from, [from[0], y - 18], [to[0], y - 18], to]], end: to, way: [0, 1] }
}
/** The nearest that a line comes to a point. */
export function farFrom({ bends }, [px, py]) {
  let least = Infinity
  for (const [a, b, c, d] of bends) {
    let last = a
    for (let n = 1; n <= 12; n++) {
      const [t, s] = [n / 12, 1 - n / 12]
      const next = [0, 1].map((k) => s ** 3 * a[k] + 3 * s * s * t * b[k] + 3 * s * t * t * c[k] + t ** 3 * d[k])
      const [dx, dy] = [next[0] - last[0], next[1] - last[1]]
      const part = Math.min(1, Math.max(0, ((px - last[0]) * dx + (py - last[1]) * dy) / (dx * dx + dy * dy || 1)))
      least = Math.min(least, Math.hypot(last[0] + part * dx - px, last[1] + part * dy - py))
      last = next
    }
  }
  return least
}
