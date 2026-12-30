// The map of the services: who calls whom, how often, and where it fails. It is moved and zoomed as Praetorium's Graph is.
import { around, callsOf, namingOf } from './calls.js'
import { coloursOf } from './colours.js'
import { glyph, h, nothing, put, s, say } from './dom.js'
import { boundsOf, farFrom, MOST, PAD, placesOf, waysOf } from './place.js'
import { count, many, took } from './words.js'

const [NEAREST, FARTHEST] = [2.5, 0.03]
/** What stands before the name of something that sends nothing itself. */
const SIGNS = {
  database: 'M2 3.200c0-1.100 1.800-2 4-2s4 .900 4 2-1.800 2-4 2-4-.900-4-2zM2 3.200v5.600c0 1.100 1.800 2 4 2s4-.900 4-2v-5.600M2 6c0 1.100 1.800 2 4 2s4-.900 4-2',
  queue: 'M1.500 3h9v6h-9zM4.500 3v6M7.500 3v6',
  address: 'M10.800 6a4.800 4.800 0 1 1-9.600 0a4.800 4.800 0 0 1 9.600 0zM1.200 6h9.600M6 1.200c-2.600 2.800-2.600 6.800 0 9.600c2.600-2.800 2.600-6.800 0-9.600',
}
const sign = (is) => s('svg', { width: 12, height: 12, viewBox: '0 0 12 12', fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 1.2, 'stroke-linejoin': 'round' }, s('path', { d: SIGNS[is] }))

export function serviceMap(praetorium, it, word, { choose }) {
  const [HIGH, LETTERS] = praetorium.touch ? [48, 16] : [40, 14]
  const about = h('div.tel-map-about', { role: 'status' })
  const button = (says, name, does, is = '') => h(`button.pill.tight${is}`, { type: 'button', 'aria-label': name, onclick: does }, says)
  const tools = h('div.tel-map-tools', button('−', 'Zoom out', () => zoom(0.8), '.tel-map-zoom'), button('Show all', null, () => all()), button('+', 'Zoom in', () => zoom(1.25), '.tel-map-zoom'))
  const under = s('g')
  const over = s('g')
  const boxes = s('g')
  const head = s('text', { class: 'tel-map-head-of' }, 'Without calls')
  const eyeBox = s('g', {}, under, over, head, boxes)
  const picture = s('svg', { class: 'tel-map-picture', tabindex: 0, role: 'group', 'aria-label': 'Map of the services. Tab goes from one to the next and Enter opens it, the arrows move the picture, plus and minus zoom, 0 shows all.' }, eyeBox)
  const none = h('div.tel-map-none', { hidden: true })
  const place = h('div.tel-map-place', picture, none)
  const box = h('section.card.tel-card.tel-map', { 'aria-label': 'Map' }, h('header', about, tools), place)

  let services = null
  let has = { calls: null, named: null }
  let naming = null
  let columns = null
  let time = null
  /** What is asked for: when that changes, all is laid out anew. */
  let looked = ''
  let map = { nodes: [], links: [] }
  let places = null
  let ways = new Map()
  /** The line that is chosen, by its id. */
  let chosen = null
  let room = { width: 0, height: 0 }
  const upright = () => room.width < 700
  const nodes = new Map()
  const lines = new Map()

  // The eye
  let eye = { x: 0, y: 0, k: 1 }
  let goal = eye
  /** Whether all is shown and stays so, until the hand takes the picture. */
  let whole = true
  let travel = 0
  const look = (to) => {
    eye = to
    eyeBox.setAttribute('transform', `translate(${-eye.x * eye.k} ${-eye.y * eye.k}) scale(${eye.k})`)
  }
  function lead(to, moving = true) {
    goal = to
    cancelAnimationFrame(travel)
    if (!moving || matchMedia('(prefers-reduced-motion: reduce)').matches) return look(to)
    const [from, since] = [eye, performance.now()]
    const middle = (one) => [one.x + room.width / one.k / 2, one.y + room.height / one.k / 2]
    const [a, b] = [middle(from), middle(to)]
    const step = (at) => {
      const t = Math.min(1, Math.max(0, (at - since) / 260))
      const e = 1 - (1 - t) ** 3
      const k = from.k * (to.k / from.k) ** e
      look(t === 1 ? to : { k, x: a[0] + (b[0] - a[0]) * e - room.width / k / 2, y: a[1] + (b[1] - a[1]) * e - room.height / k / 2 })
      if (t < 1) travel = requestAnimationFrame(step)
    }
    travel = requestAnimationFrame(step)
  }
  const hand = (to) => (cancelAnimationFrame(travel), (whole = false), (goal = to), look(to))
  /** All of the picture; on a narrow screen its beginning, as large as it is wide enough for. */
  function wholeOf() {
    const { x, y, w, h } = boundsOf(places, map.links)
    const k = Math.max(FARTHEST, Math.min(MOST, room.width / (w + 2 * (upright() ? 14 : PAD)), upright() ? Infinity : room.height / (h + 2 * PAD)))
    const [free, below] = [room.width / k - w, room.height / k - h]
    return { k, x: x - free / 2, y: y - (upright() && below < 2 * PAD ? PAD : below / 2) }
  }
  function lay() {
    places = placesOf(map, { ...room, upright: upright(), size: sizeOf() })
    whole = true
  }
  function all() {
    if (!map.nodes.length) return
    lay()
    draw()
    lead(wholeOf())
  }
  function zoom(by, px = room.width / 2, py = room.height / 2, moving = true) {
    const base = moving ? goal : eye
    const k = Math.min(NEAREST, Math.max(FARTHEST, base.k * by))
    const to = { k, x: base.x + px / base.k - px / k, y: base.y + py / base.k - py / k }
    if (moving) (whole = false), lead(to)
    else hand(to)
  }

  // What stands where
  const pen = document.createElement('canvas').getContext('2d')
  const wide = (text) => ((pen.font = `500 ${LETTERS}px ${getComputedStyle(picture).fontFamily}`), pen.measureText(text).width)
  /** All boxes have one size, that of the longest name. */
  const sizeOf = () => ({ w: Math.ceil(Math.max(90, ...map.nodes.map((one) => wide(one.name || 'no name'))) + 52), h: HIGH })
  function cut(text) {
    const most = places.size.w - 50
    if (wide(text) <= most) return text
    let n = text.length
    while (n > 1 && wide(`${text.slice(0, n)}…`) > most) n--
    return `${text.slice(0, n)}…`
  }
  const strong = (n) => 1.4 + 2.6 * (Math.log(n) / Math.log(Math.max(10, ...map.links.map((one) => one.n))))

  /** Sets only what is not so yet, so that news touches nothing else. */
  const set = (element, given) => {
    for (const [name, value] of Object.entries(given)) {
      if (value === null || value === false) element.removeAttribute(name)
      else if (element.getAttribute(name) !== String(value)) element.setAttribute(name, value)
    }
  }
  /** Each in an element of its own that it keeps, by its id. */
  function each(known, all, begin, draw) {
    const now = new Set(all.map((one) => one.id))
    for (const [id, one] of known) if (!now.has(id)) one.element.remove(), known.delete(id)
    for (const one of all) {
      if (!known.has(one.id)) known.set(one.id, begin(one))
      draw(known.get(one.id), one)
    }
  }
  function draw() {
    if (!services || !has.calls || !has.named || !room.width) return
    const own = word('service')
    const every = callsOf(services, has.calls, has.named)
    map = own ? around(every, own) : every
    const empty = !map.nodes.length || (own && !map.links.length)
    none.hidden = !empty
    picture.style.visibility = empty ? 'hidden' : ''
    tools.hidden = !!empty
    if (empty) put(none, nothing(own ? `No calls to or from ${own} in this time` : 'No service sent spans in this time'))
    if (!map.links.some((one) => one.id === chosen)) chosen = null
    if (!map.nodes.length) return tell()
    const first = !places
    if (first) lay()
    else places = placesOf(map, { ...room, upright: places.upright, size: places.size }, places)
    const { size, at } = places
    ways = waysOf(map.links, places)
    const colours = coloursOf(services.map((one) => one.name))
    set(head, { x: places.head?.x ?? 0, y: places.head?.y ?? 0 })
    head.style.display = places.head && !own ? '' : 'none'
    each(nodes, map.nodes, (one) => {
      const element = s('g', { class: 'tel-map-node', 'data-id': one.id }, s('rect', { rx: 11 }), s('g'), s('text', { x: 34, dy: '0.35em' }))
      boxes.append(element)
      if (!first) element.classList.add('tel-map-new')
      return { element, looks: '' }
    }, (kept, one) => {
      const { x, y } = at.get(one.id)
      const opens = one.is === 'service' && one.name && one.name !== own
      const name = one.name || 'no name'
      set(kept.element, { transform: `translate(${x} ${y})`, role: opens ? 'button' : null, tabindex: opens ? 0 : null, 'aria-label': opens ? `${name}${one.bad ? ', has errors' : ''}` : null, 'data-errors': one.bad ? '' : null, 'aria-current': one.name === own && one.is === 'service' ? 'true' : null, 'data-is': one.is })
      const looks = JSON.stringify([one.is, one.live, name, size])
      if (kept.looks === looks) return
      kept.looks = looks
      const [frame, mark, text] = kept.element.children
      set(frame, { width: size.w, height: size.h })
      frame.style.setProperty('--edge', (one.is === 'service' && colours.get(one.name)) || null)
      mark.replaceChildren(one.is === 'service' ? glyph(one.live ? 'live' : 'past') : sign(one.is))
      set(mark, { transform: `translate(14 ${size.h / 2 - 6})` })
      set(text, { y: size.h / 2 })
      say(text, cut(name))
      set(kept.element, { 'data-tip': text.textContent === name ? null : name })
    })
    each(lines, map.links, () => ({ element: s('g', { class: 'tel-map-line', role: 'button', tabindex: 0 }, s('path', { class: 'tel-map-halo' }), s('path', { class: 'tel-map-way' }), s('path', { class: 'tel-map-tip' })) }), ({ element }, one) => {
      const layer = one.failed ? over : under
      if (element.parentNode !== layer) layer.append(element)
      const width = strong(one.n)
      const { bends, end: [x, y], way: [dx, dy] } = ways.get(one.id)
      const tip = 5 + 1.6 * width
      const [ex, ey] = [x - dx * 2, y - dy * 2]
      const d = `M${bends[0][0]}${bends.map(([, a, b, c], n) => `C${a} ${b} ${n === bends.length - 1 ? [c[0] - dx * (tip - 1), c[1] - dy * (tip - 1)] : c}`).join('')}`
      const [halo, line, arrow] = element.children
      set(element, { 'data-id': one.id, 'data-failed': one.failed ? '' : null, 'aria-pressed': String(one.id === chosen), 'aria-label': `${nameOf(one.from)} calls ${nameOf(one.to)}: ${many(one.n, 'call')}, ${count(one.failed)} failed` })
      // The larger the part that failed, the redder; a single one is still seen.
      element.style.setProperty('--red-part', `${Math.round(45 + 55 * Math.sqrt(one.failed / one.n))}%`)
      set(halo, { d, 'stroke-width': width + 9 })
      set(line, { d, 'stroke-width': width.toFixed(2) })
      set(arrow, { d: `M${ex} ${ey}L${ex - dx * tip - dy * tip * 0.5} ${ey - dy * tip - dx * tip * 0.5}L${ex - dx * tip + dy * tip * 0.5} ${ey - dy * tip + dx * tip * 0.5}z` })
    })
    // Many lines seen at once are a texture, from which those one points at step out.
    picture.style.setProperty('--faint', Math.min(1, Math.max(0.3, 70 / map.links.length)))
    tell()
    if (first) lead(wholeOf(), false)
    else if (whole) {
      // Who comes in stands in sight.
      const [now, to] = [boundsOf(places, map.links), wholeOf()]
      if (now.x < goal.x || now.y < goal.y || now.x + now.w > goal.x + room.width / goal.k || (!upright() && now.y + now.h > goal.y + room.height / goal.k)) lead(to)
    }
  }
  const nameOf = (id) => map.nodes.find((one) => one.id === id)?.name || 'no name'

  // What is said above the picture
  let told = ''
  function tell() {
    const one = map.links.find((link) => link.id === chosen)
    const own = word('service')
    const others = (end, other) => map.links.filter((link) => link[end] === own && link[other] !== own).length
    const is = JSON.stringify([one, own, map.nodes.length, map.links.length, own && [others('from', 'to'), others('to', 'from')]])
    if (is === told) return
    told = is
    if (!one) {
      return put(about, !map.nodes.length || (own && !map.links.length) ? null : [h('span', own ? `Calls ${count(others('from', 'to'))}, called by ${count(others('to', 'from'))}` : `${many(map.nodes.filter((one) => one.is === 'service').length, 'service')}, ${many(map.links.length, 'connection')}`),
        map.links.length ? h('span.quiet', 'Choose a line to see its calls') : null])
    }
    const [from, to] = [nameOf(one.from), nameOf(one.to)]
    put(about, h('b.tel-map-pair', h('span', from), h('span.quiet', '→'), h('span', to)),
      h('span.tel-map-facts', h('span', many(one.n, 'call')), one.failed ? h('span.tel-bad', `${count(one.failed)} failed`) : h('span.quiet', 'none failed'),
        h('span', h('span.quiet', 'median '), took(one.middle)), h('span', h('span.quiet', '95% within '), took(one.slow))),
      h('span.tel-map-leads', button('Show traces', null, () => leads(one)), one.failed ? button('Show failed', 'Show traces with failed calls', () => leads(one, true)) : null, button('×', 'Close', () => pick(null))))
  }
  const leads = ({ from, to, targets }, failed = false) => praetorium.set({
    show: 'traces', service: '', text: '', caller: from, called: to.startsWith('\n') ? '' : to, named: targets.length ? JSON.stringify(targets) : '', failed: failed ? '1' : '',
  })
  function pick(id) {
    chosen = id
    for (const [own, { element }] of lines) set(element, { 'aria-pressed': String(own === id) })
    tell()
    // What tells of a line comes up over the picture on a narrow screen, and must not cover the line.
    const way = ways.get(id)
    if (!way || !upright()) return
    const free = room.height - about.offsetHeight - 40
    const low = Math.max(...way.bends.flat().map(([, y]) => (y - goal.y) * goal.k))
    if (low > free) (whole = false), lead({ ...goal, y: goal.y + (low - free) / goal.k })
  }

  // The hand
  /** What lies under a point of the screen: a service, else the nearest lines, else the service that a finger just missed. */
  function hit(event) {
    if (!places) return null
    const area = picture.getBoundingClientRect()
    const [px, py] = [(event.clientX - area.left) / eye.k + eye.x, (event.clientY - area.top) / eye.k + eye.y]
    const finger = event.pointerType === 'touch'
    const { size } = places
    const beside = (slack) => map.nodes.find(({ id }) => {
      const { x, y } = places.at.get(id)
      return px >= x - slack && px <= x + size.w + slack && py >= y - slack && py <= y + size.h + slack
    })
    const node = beside(0)
    if (node) return { node }
    // Lines share a part of their way; what is drawn on top comes first.
    const far = map.links.map((link) => ({ link, far: farFrom(ways.get(link.id), [px, py]) * eye.k }))
    const least = Math.min(...far.map((one) => one.far))
    if (least < (finger ? 22 : 8)) return { links: far.filter((one) => one.far < least + 2).map((one) => one.link).sort((a, b) => Number(!a.failed) - Number(!b.failed)) }
    const near = finger && beside(Math.max(0, (44 / eye.k - size.h) / 2))
    return near ? { node: near } : null
  }
  function point(at) {
    const own = at?.node?.id
    const opens = at?.links || nodes.get(own)?.element.hasAttribute('role')
    picture.classList.toggle('tel-map-over', !!opens)
    for (const [id, { element }] of nodes) element.classList.toggle('tel-map-lit', id === own && !!opens)
    for (const link of map.links) lines.get(link.id)?.element.classList.toggle('tel-map-lit', link === at?.links?.[0] || link.from === own || link.to === own)
  }
  function open(at) {
    // Pressed again, the next line that runs there is chosen, and after the last one none.
    if (at?.links) pick(at.links[at.links.findIndex((one) => one.id === chosen) + 1]?.id ?? null)
    else if (at?.node) nodes.get(at.node.id).element.hasAttribute('role') && choose(at.node.name)
    else pick(null)
  }
  let grip = null
  /** The fingers on the picture. Two of them take it as one takes a sheet of paper. */
  const fingers = new Map()
  const where = (event) => ({ x: event.clientX, y: event.clientY })
  function pinch(event) {
    const area = picture.getBoundingClientRect()
    const both = () => {
      const [a, b] = [...fingers.values()]
      return { x: (a.x + b.x) / 2 - area.left, y: (a.y + b.y) / 2 - area.top, far: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) }
    }
    const was = both()
    fingers.set(event.pointerId, where(event))
    const is = both()
    const k = Math.min(NEAREST, Math.max(FARTHEST, (eye.k * is.far) / was.far))
    hand({ k, x: eye.x + was.x / eye.k - is.x / k, y: eye.y + was.y / eye.k - is.y / k })
  }
  function leave(event) {
    fingers.delete(event.pointerId)
    const [left] = fingers.values()
    grip = left ? { ...left, moved: true } : null
  }
  const does = {
    pointerdown(event) {
      if (event.button) return
      fingers.set(event.pointerId, where(event))
      picture.setPointerCapture(event.pointerId)
      grip = fingers.size > 1 ? null : { ...where(event), moved: false }
    },
    pointermove(event) {
      if (fingers.size === 2 && fingers.has(event.pointerId)) return pinch(event)
      if (!grip) return void (event.pointerType === 'touch' || point(hit(event)))
      const [dx, dy] = [event.clientX - grip.x, event.clientY - grip.y]
      if (!grip.moved && Math.hypot(dx, dy) < (event.pointerType === 'touch' ? 10 : 4)) return
      grip = { ...where(event), moved: true }
      hand({ ...eye, x: eye.x - dx / eye.k, y: eye.y - dy / eye.k })
    },
    pointerup(event) {
      const taps = grip && !grip.moved
      leave(event)
      if (taps) open(hit(event))
    },
    pointercancel: leave,
    pointerleave: () => point(null),
    keydown(event) {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const move = (dx, dy) => () => ((whole = false), lead({ ...goal, x: goal.x + (dx * 140) / goal.k, y: goal.y + (dy * 140) / goal.k }))
      const id = event.target.closest('[role=button]')?.dataset.id
      const enter = () => {
        const link = map.links.find((one) => one.id === id)
        open(link ? { links: [link] } : { node: map.nodes.find((one) => one.id === id) })
      }
      const own = { ArrowLeft: move(-1, 0), ArrowRight: move(1, 0), ArrowUp: move(0, -1), ArrowDown: move(0, 1), '+': () => zoom(1.25), '=': () => zoom(1.25), '-': () => zoom(0.8), 0: all, ...(id !== undefined && { Enter: enter, ' ': enter }), ...(chosen && { Escape: () => pick(null) }) }[event.key]
      if (!own || (event.shiftKey && /^Digit/.test(event.code))) return
      event.preventDefault()
      event.stopPropagation()
      own()
    },
    // Whom the keyboard comes to is brought into sight.
    focusin({ target }) {
      const spot = places?.at.get(target.dataset.id)
      if (!spot || !target.matches(':focus-visible')) return
      const { w, h } = places.size
      if (spot.x < goal.x || spot.y < goal.y || spot.x + w > goal.x + room.width / goal.k || spot.y + h > goal.y + room.height / goal.k) (whole = false), lead({ ...goal, x: spot.x + w / 2 - room.width / goal.k / 2, y: spot.y + h / 2 - room.height / goal.k / 2 })
    },
  }
  for (const [name, then] of Object.entries(does)) picture.addEventListener(name, then)
  picture.addEventListener('wheel', (event) => {
    event.preventDefault()
    const area = picture.getBoundingClientRect()
    zoom(Math.exp(-event.deltaY * (event.deltaMode ? 0.05 : 0.0016)), event.clientX - area.left, event.clientY - area.top, false)
  }, { passive: false })

  const size = new ResizeObserver(() => {
    const [width, height] = [place.clientWidth, place.clientHeight]
    if (!width || !height || (width === room.width && height === room.height)) return
    const was = room
    room = { width, height }
    if (!places) return draw()
    if (whole) return (places = null), draw()
    // What the hand has brought to the middle stays there.
    lead({ ...goal, x: goal.x + (was.width - width) / goal.k / 2, y: goal.y + (was.height - height) / goal.k / 2 }, false)
  })
  size.observe(place)
  // The names are as wide as their letters are once these have come.
  document.fonts?.ready.then(() => places && whole && ((places = null), draw()))

  const asked = ['map columns', 'map calls', 'map named']
  function askAgain() {
    const values = { span: time.span, from: time.from, to: time.to, table: it.traces }
    it.live('map calls', 'calls', values, ({ rows }) => ((has.calls = rows), draw()))
    naming = columns && namingOf(columns)
    if (naming) it.live('map named', 'calls_named', { ...values, ...naming }, ({ rows }) => ((has.named = rows), draw()))
    else if (columns) it.stop('map named'), (has.named = []), draw()
  }
  return {
    box,
    ask(now) {
      time = now
      const is = JSON.stringify([now.span, now.from, now.to, word('service')])
      if (is !== looked) {
        // The same spans are looked at in another way, or others.
        if (!looked || JSON.parse(looked).slice(0, 3).join() !== [now.span, now.from, now.to].join()) has = { calls: null, named: null }
        looked = is
        places = chosen = null
      }
      if (!it.knows.traces) return (has = { calls: [], named: [] }), draw()
      it.live('map columns', 'trace_columns', { table: it.traces }, ({ rows }) => ((columns = rows.map((row) => row.name)), askAgain()))
      askAgain()
      draw()
    },
    stop: () => asked.forEach((name) => it.stop(name)),
    /** Who sent something in this time; null as long as that isn't known. */
    services: (all) => ((services = all), looked && draw()),
    end: () => (size.disconnect(), cancelAnimationFrame(travel)),
  }
}
