// The waterfall: a row for each span with its name, its service, how long it took and its bar on one scale of time. Only the
// rows in sight are drawn, so that a level of thousands is no more work than one of ten.
import { fill, glyph, h, s } from './dom.js'
import { bar, bars, moment as momentOf, ticks } from './scale.js'
import { endOf } from './spans.js'
import { count, large, many, took } from './words.js'

/** Further than this and a finger or the mouse has drawn over the time, and not pressed. */
const FAR = 6
/** Between a bar and its time, how wide the place of a point or a ring is, and how round a line turns off. */
const GAP = 10
/** From so many pixels on a bar has room for marks. */
const ROOMY = 40
const NODE = 22
const TURN = 8

/** The rows from `first` to `end`, each with `lines`: for every level above it whether something follows there further down. */
export function branches(rows, first, end) {
  const seen = []
  const follows = []
  for (let n = rows.length - 1; n >= first; n--) {
    const row = rows[n]
    if (n < end) seen.unshift({ ...row, lines: Array.from({ length: row.depth }, (_, k) => !!follows[k + 1]) })
    follows.length = row.depth + 1
    follows[row.depth] = true
  }
  return seen
}

/**
 * `picks(key)` hears of a row that is pressed, `folds(key)` of one that is folded or unfolded, `part(from, to)` of another
 * part of the time, with null of all of it. `sees(ids)` hears which spans are in sight, so that what their bars have to tell
 * is asked for.
 */
export function waterfall({ touch, picks, folds, part, sees = () => {} }) {
  // The longest time there can be, to keep room for beside the bars.
  const longest = h('span.tel-longest', { 'aria-hidden': 'true' }, 'up to 9 min 59 s')
  const head = h('div.tel-fall-head.quiet', h('span', 'Name'), h('span.tel-serv', 'Service'), h('div.tel-ticks', longest))
  const scale = head.lastChild
  const room = h('div.tel-room')
  const list = h('div.scroll.tel-fall-list', { role: 'tree', tabindex: '0', 'aria-label': 'Spans' }, room)
  const drawn = h('div.tel-drawn', { hidden: true })
  const box = h('div.tel-fall', head, list, drawn)
  let is = null
  let high = 40
  /** How wide the scale of time is; what is right of it is for the times beside the bars. */
  let width = 0
  let full = 0
  let names = 0
  /** How much of a row is below its name. */
  let below = 0
  const see = new ResizeObserver(() => measure())
  see.observe(list)
  see.observe(scale)
  function measure() {
    if (!list.clientWidth) return
    high = parseFloat(getComputedStyle(list).getPropertyValue('--high')) || 40
    full = scale.clientWidth
    width = Math.max(40, full - longest.offsetWidth - GAP)
    // On a narrow place the time stands below the name.
    below = parseFloat(getComputedStyle(list).getPropertyValue('--below')) || 0
    names = head.firstChild.offsetWidth || full
    draw()
  }

  const nameHigh = () => high - below
  const x = (at) => ((at - is.from) / (is.to - is.from || 1)) * width
  function draw() {
    if (!is || !width) return
    const { rows, from, to, colours, chosen, marks, moment } = is
    box.classList.toggle('tel-one', colours.size < 2)
    const all = ticks(from, to, width / 110)
    scale.replaceChildren(longest, ...all.map(({ at, says }) => h('span', { style: `left:${x(at).toFixed(1)}px` }, says)))
    room.style.height = `${rows.length * high}px`
    const first = Math.max(0, Math.floor(list.scrollTop / high) - 4)
    const seen = branches(rows, first, first + Math.ceil(list.clientHeight / high) + 9)
    // A deep tree is indented less, so that more than half of the column stays for the names.
    const deepest = Math.max(1, ...seen.map((row) => row.depth))
    const step = Math.min(touch ? 24 : 21, (names * 0.4) / deepest)
    fill(room, seen.map((row, n) => ({ ...row, top: (first + n) * high })), (row) => row.key, (row) => rowOf(row, all, step), (row) =>
      JSON.stringify([row.origin, row.own, row.marks, row.lines, row.top, row.depth, row.n, row.opened, row.span?.name, row.span?.failed, row.span?.took, row.group?.n, row.group?.spans.length, row.group?.failed, row.group?.most, row.rest?.spans.length, row.hit, chosen === row.key, marks?.has(row.key), !!marks, from, to, width, step, moment, colours.size]))
    sees(seen.flatMap((row) => row.span?.id ?? []))
    if (seen.some((row) => row.key === chosen)) list.setAttribute('aria-activedescendant', 'tel-chosen')
    else list.removeAttribute('aria-activedescendant')
  }
  /** The lines that join a row to what it lies in and to what lies in it. They stand beside its name, and never where its time
      is written. */
  function linesOf({ depth, lines, opened }, step) {
    const high = nameHigh()
    const at = (depth) => depth * step + NODE / 2
    const middle = high / 2
    const d = lines.map((goes, n) => {
      const left = at(n)
      // The last one turns off, all others go on to the next below.
      if (n === depth - 1) return goes ? `M${left} 0V${high}M${left} ${middle}H${at(depth)}` : `M${left} 0V${middle - TURN}q0 ${TURN} ${Math.min(TURN, step)} ${TURN}H${at(depth)}`
      return goes ? `M${left} 0V${high}` : ''
    }).join('') + (opened ? `M${at(depth)} ${middle}V${high}` : '')
    return s('svg', { class: 'tel-branch', width: at(depth) + 2, height: high, 'aria-hidden': 'true' }, d ? s('path', { d }) : null)
  }
  function rowOf(row, all, step) {
    const { colours, chosen, marks, moment, from, to } = is
    const { span, group, depth, n, opened } = row
    const place = `top:${row.top}px`
    const indent = `padding-left:${(depth * step).toFixed(1)}px`
    if (!span && !group) return h('div.tel-row.tel-note.quiet', { style: place }, linesOf({ ...row, opened: false }, step), h('span.tel-span-name', { style: indent }, h('span.tel-node'), h('span', row.waits ? 'Loading' : `The ${count(row.rest.spans.length)} longest of ${count(row.rest.n)} are listed`)))
    const one = span ?? group
    const isChosen = chosen === row.key
    const failed = span ? span.failed : group.failed > 0
    const colour = colours.get(one.service) ?? 'var(--ash)'
    // What took no time is a moment, and has none to tell.
    const says = span ? (span.took ? took(span.took) : '') : group.most ? `up to ${took(group.most)}` : ''
    const node = n
      ? h('button.tel-node', { type: 'button', tabindex: '-1', 'aria-label': `${opened ? 'Fold' : 'Unfold'} ${one.name}`, 'data-tip': many(n, group ? 'equal span' : 'span') }, h('span', { class: `tel-ring${opened ? '' : ' tel-folded'}` }, `${group ? '×' : ''}${n < 1000 ? n : large(n)}`))
      : h('span.tel-node', h('i.tel-point'))
    return h('div', {
      class: ['tel-row', isChosen && 'tel-chosen', one.away && 'tel-gone', marks && (marks.has(row.key) ? 'tel-marked' : 'tel-aside'), row.hit && 'tel-hit'].filter(Boolean).join(' '),
      id: isChosen ? 'tel-chosen' : null, style: `${place};--colour:${colour}`, role: 'treeitem', 'data-key': row.key, 'aria-level': depth + 1, 'aria-expanded': n ? String(opened) : null, 'aria-selected': String(isChosen),
      'aria-label': `${one.name}, ${group ? `${count(group.n)} equal spans` : ''}${group && says ? ', ' : ''}${says}${failed ? ', failed' : ''}`,
    },
      linesOf(row, step),
      h('span.tel-span-name', { style: indent }, node, failed ? glyph('failed') : null, h('span.cut', one.name), group ? h('span.tel-sum.quiet.small', group.total ? `${took(group.total)} in all` : many(group.n, 'time')) : null),
      h('span.tel-serv.cut', one.service), track(row, { all, says, from, to, moment: isChosen ? moment : null }))
  }
  /** The time of a row: its bar on the scale, and how long it took beside it. */
  function track({ span, group, own, marks = [], origin }, { all, says, from, to, moment }) {
    const whole = is.whole[1]
    const lines = [...all.map(({ at }) => s('path', { d: `M${x(at).toFixed(1)} 0V${high}`, class: 'tel-grid' })), moment !== null && moment >= from && moment <= to ? s('path', { d: `M${x(moment).toFixed(1)} 0V${high}`, class: 'tel-moment' }) : null]
    const element = h('span.tel-span-time', { 'aria-hidden': 'true' }, s('svg', { width: full, height: high }, ...lines))
    const at = bar(span ?? { at: group.at, took: group.end - group.at }, from, to, width)
    if (!at) return element
    const isMoment = !(span ? span.took : group.end - group.at)
    if (isMoment) {
      element.append(h('i', { class: 'tel-moment-of', style: `left:${x((span ?? group).at).toFixed(1)}px`, 'data-tip': momentOf((span ?? group).at, whole) }))
      return element
    }
    /** The parts of a bar, in the bar's own pixels. */
    const parts = (spans, name) => bars(spans, from, to, width).map((one) => h('i', { class: name, style: `left:${(one.left - at.left).toFixed(1)}px;width:${one.width.toFixed(1)}px` }))
    let tip = null
    let inside
    if (span) {
      // Faint over its whole time, solid where it worked itself and did not wait for the spans in it.
      const mine = (own ?? []).map(([from, to]) => ({ at: from, took: to - from }))
      inside = parts(mine, 'tel-own')
      const share = mine.reduce((sum, one) => sum + one.took, 0) / (span.took || 1)
      tip = `From ${momentOf(span.at, whole)} to ${momentOf(endOf(span), whole)}${own && span.n ? `, ${Math.round(share * 100)}% its own work` : ''}`
    } else inside = [parts(group.spans.filter((one) => one.n), 'tel-waited'), parts(group.spans.filter((one) => !one.n), 'tel-own')]
    element.append(h('span', { class: 'tel-span-bar', style: `left:${at.left.toFixed(1)}px;width:${at.width.toFixed(1)}px`, 'data-tip': tip }, inside))
    // On a short bar nobody could tell where they stand, and of those that would touch each other the first is enough.
    let free = -Infinity
    if (at.width >= ROOMY) for (const { at: when, is: kind, bad, name } of marks.toSorted((a, b) => a.at - b.at)) {
      const here = Math.min(width - 6, Math.max(6, x(when)))
      if (when < from || when > to || here < free) continue
      free = here + 12
      element.append(h('i', { class: `tel-sign tel-sign-${kind}${bad ? ' tel-sign-bad' : ''}`, style: `left:${here.toFixed(1)}px`, 'data-tip': `${name}, ${momentOf(when, whole)}` }))
    }
    // Where it went wrong: at the end of the span, when that was known. What it lies in has only the cross.
    if (origin && endOf(span) >= from && endOf(span) <= to) element.append(h('i.tel-ended', { style: `left:${(at.left + at.width).toFixed(1)}px` }))
    if (says) element.append(h('span.tel-took-of', { style: `left:${(at.left + at.width + GAP).toFixed(1)}px` }, says))
    return element
  }
  list.addEventListener('scroll', draw, { passive: true })

  list.addEventListener('click', (event) => {
    const row = event.target.closest('.tel-row')
    const key = row?.dataset.key
    if (!key || drew) return
    // Once more on the chosen one folds it or unfolds it, as its button does.
    if (event.target.closest('button.tel-node') || (key === is.chosen && row.hasAttribute('aria-expanded'))) folds(key)
    else picks(key)
  })
  list.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.altKey || event.metaKey) return
    const at = is.rows.findIndex((row) => row.key === is.chosen)
    const row = is.rows[at]
    const to = (n, by) => {
      while (is.rows[n] && !is.rows[n].span && !is.rows[n].group) n += by
      if (is.rows[n]) picks(is.rows[n].key), show(is.rows[n].key)
    }
    const does = {
      ArrowDown: () => to(at + 1, 1), ArrowUp: () => to(at - 1, -1), Home: () => to(0, 1), End: () => to(is.rows.length - 1, -1),
      ArrowRight: () => row?.n && (row.opened ? to(at + 1, 1) : folds(row.key)),
      ArrowLeft: () => row && (row.opened ? folds(row.key) : to(is.rows.findLastIndex((one, n) => n < at && one.depth < row.depth), -1)),
    }[event.key]
    if (!does) return
    event.preventDefault()
    does()
  })
  /** Brings a row into sight; one that is in sight stays where it is. */
  function show(key) {
    const at = is?.rows.findIndex((row) => row.key === key) ?? -1
    if (at < 0 || !list.clientHeight) return
    const [top, end] = [at * high, (at + 1) * high]
    if (top < list.scrollTop || end > list.scrollTop + list.clientHeight) list.scrollTop = top - (list.clientHeight - high) / 2
    draw()
  }

  // Drawing over the time chooses a part, turning the wheel with Ctrl makes it smaller or larger there.
  let drew = false
  const clamp = (at) => Math.min(is.to, Math.max(is.from, at))
  const timeAt = (clientX) => is.from + ((clientX - trackLeft()) / width) * (is.to - is.from)
  const trackLeft = () => scale.getBoundingClientRect().left
  function near(at, by) {
    const wide = Math.max(100, Math.min(is.whole[1] - is.whole[0], (is.to - is.from) * by))
    const from = Math.max(is.whole[0], Math.min(is.whole[1] - wide, at - ((at - is.from) / (is.to - is.from)) * wide))
    wide >= is.whole[1] - is.whole[0] ? part(null) : part(from, from + wide)
  }
  function shift(by) {
    const wide = is.to - is.from
    const from = Math.max(is.whole[0], Math.min(is.whole[1] - wide, is.from + by))
    if (from !== is.from) part(from, from + wide)
  }
  box.addEventListener('pointerdown', (event) => {
    drew = false
    // A finger on the rows scrolls them, so it draws on the scale alone.
    if (!is || event.button || !event.target.closest(event.pointerType === 'touch' ? '.tel-ticks' : '.tel-span-time, .tel-ticks')) return
    const start = event.clientX
    const [low, up] = [trackLeft(), trackLeft() + width]
    const inside = (x) => Math.min(up, Math.max(low, x))
    const move = (event) => {
      if (Math.abs(event.clientX - start) > FAR) drew = true
      if (!drew) return
      const [a, b] = [inside(start), inside(event.clientX)].sort((a, b) => a - b)
      drawn.hidden = false
      drawn.style.cssText = `left:${a - box.getBoundingClientRect().left}px;width:${b - a}px`
    }
    const stop = new AbortController()
    const end = (event) => {
      stop.abort()
      drawn.hidden = true
      if (event.type === 'pointerup' && drew) {
        const [a, b] = [start, event.clientX].map((x) => clamp(timeAt(x))).sort((a, b) => a - b)
        if (b - a >= 1) part(a, b)
      }
    }
    event.preventDefault()
    list.focus({ preventScroll: true })
    addEventListener('pointermove', move, { signal: stop.signal })
    for (const name of ['pointerup', 'pointercancel']) addEventListener(name, end, { signal: stop.signal })
  })
  box.addEventListener('wheel', (event) => {
    if (!is) return
    const aside = event.shiftKey ? event.deltaY || event.deltaX : Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : 0
    if (event.ctrlKey) near(clamp(timeAt(event.clientX)), Math.exp(event.deltaY / 300))
    else if (aside && is.to - is.from < is.whole[1] - is.whole[0]) shift((aside / width) * (is.to - is.from))
    else return
    event.preventDefault()
  }, { passive: false })
  // By finger: two make the part smaller or larger, one that goes sideways moves it.
  let held = null
  const touching = (event) => {
    const [a, b] = event.touches
    held = !is ? null : b ? { two: Math.max(24, Math.abs(a.clientX - b.clientX)), at: clamp(timeAt((a.clientX + b.clientX) / 2)), from: is.from, to: is.to } : a ? { x: a.clientX, y: a.clientY, from: is.from, goes: false } : null
  }
  const moving = (event) => {
    if (!held || !event.cancelable) return
    const [a, b] = event.touches
    if (held.two && b) {
      event.preventDefault()
      const wide = Math.max(100, Math.min(is.whole[1] - is.whole[0], (held.to - held.from) * (held.two / Math.max(24, Math.abs(a.clientX - b.clientX)))))
      const middle = ((a.clientX + b.clientX) / 2 - trackLeft()) / width
      const from = Math.max(is.whole[0], Math.min(is.whole[1] - wide, held.at - middle * wide))
      wide >= is.whole[1] - is.whole[0] ? part(null) : part(from, from + wide)
    } else if (!held.two && is.to - is.from < is.whole[1] - is.whole[0]) {
      const [dx, dy] = [a.clientX - held.x, a.clientY - held.y]
      if (!held.goes && Math.hypot(dx, dy) < FAR) return
      if (!held.goes && Math.abs(dy) >= Math.abs(dx)) return void (held = null)
      held.goes = true
      event.preventDefault()
      shift(held.from - (dx / width) * (is.to - is.from) - is.from)
    }
  }
  box.addEventListener('touchstart', (event) => {
    if (event.target.closest('.tel-ticks')) return
    touching(event)
    // What was touched hears of its finger to the end, also when its row has been drawn anew by then.
    const stop = new AbortController()
    event.target.addEventListener('touchmove', moving, { passive: false, signal: stop.signal })
    for (const name of ['touchend', 'touchcancel']) event.target.addEventListener(name, (event) => {
      if (![...event.touches].some((one) => one.target === event.target)) stop.abort()
      touching(event)
    }, { signal: stop.signal })
  }, { passive: true })

  return {
    box, list, show, high: () => high,
    /** The keys of the rows in sight. */
    seen: () => is.rows.slice(Math.floor(list.scrollTop / high), Math.ceil((list.scrollTop + list.clientHeight) / high)).map((row) => row.key),
    /** `rows`, the time `from` and `to` that is shown and the `whole` of it, `colours` by service, the key that is `chosen`,
        the keys in `marks`, and a `moment` in time or null. */
    draw(next) {
      is = next
      box.classList.toggle('tel-near', is.to - is.from < is.whole[1] - is.whole[0])
      width ? draw() : measure()
    },
    end: () => see.disconnect(),
  }
}
