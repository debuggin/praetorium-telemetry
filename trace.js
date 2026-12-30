// A trace in the whole place of the page: its spans over time at the left, all of the chosen one at the right, and what the
// programs wrote meanwhile. Of a large one only what is unfolded is asked for, since a trace may have half a million spans.
import { aboutGroup, aboutSpan, logLine } from './lib/about.js'
import { coloursOf } from './lib/colours.js'
import { choice, fill, glyph, h, nothing, put, root, s, say } from './lib/dom.js'
import { waterfall } from './lib/fall.js'
import { traceWords } from './lib/leads.js'
import { logKey, stateOf } from './lib/lines.js'
import { FOUND, loader } from './lib/load.js'
import { moment as momentOf } from './lib/scale.js'
import { shares } from './lib/spans.js'
import { BEFORE, msOf, now, store } from './lib/store.js'
import { count, lasts, many, took, when } from './lib/words.js'

/** Two arrows towards each other fold, and away from each other unfold. */
const folds = (open) => s('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }, s('path', { d: open ? 'M4.500 6L8 2.500 11.500 6M4.500 10L8 13.500 11.500 10' : 'M4.500 2.500L8 6l3.500-3.500M4.500 13.500L8 10l3.500 3.500' }))
/** So many lines of the logs at first, and so many more at a time. */
const LINES = 500

export function trace(element, praetorium, { id, since, at = '', line = '', back, onBoard, nextTo = null }) {
  const it = store(praetorium)
  const values = { table: it.traces, trace: id, since }
  const load = loader(it, id, since)
  let whole = null
  let services = []
  let colours = new Map()
  /** What is unfolded, and in a list of found spans, where all is, what is folded. */
  let open = new Set()
  let shut = new Set()
  /** The key of the span or the group that is chosen. */
  let chosen = ''
  /** The part of the time that is shown, or null for all of it. */
  let part = null
  /** Only these spans are shown: `{ is: 'failed' | 'text', ids, all, total }`. */
  let only = null
  /** The spans that failed, by the time they began. */
  let failed = []
  /** Those of them that have no failed one in them: there it went wrong. */
  let origins = new Set()
  /** The slowest path, as the keys of its rows, while it is asked for. */
  let path = null
  let moment = null
  let lines = []

  const title = h('h1.cut')
  const about = h('p.tel-facts.quiet')
  const tools = h('div.tel-trace-set')
  const steps = h('div.tel-trace-set')
  let typing = 0
  // On a board there is no keyboard.
  const typed = !onBoard && !(praetorium.touch && !matchMedia('(pointer: coarse)').matches)
  const text = h('input.field.tel-find', { type: 'search', placeholder: 'Search spans', 'aria-label': 'Search spans by name or attribute', oninput: () => {
    clearTimeout(typing)
    typing = setTimeout(() => finds(text.value.trim()), 300)
  }, onkeydown: (event) => {
    if (event.key !== 'Enter' || only?.is !== 'text') return
    event.preventDefault()
    go(found(), event.shiftKey ? -1 : 1)
  } })
  const away = h('p.tel-away', { role: 'alert', hidden: true })
  const fall = waterfall({ touch: praetorium.touch, picks: (key) => choose(key), folds: fold, part: shows, sees: tells })
  const none = h('div', { hidden: true })
  const side = h('div.scroll.tel-about')
  const stream = h('div.scroll.tel-stream-list')
  const older = h('button.pill.tight.tel-older', { type: 'button', hidden: true, onclick: () => ((most += LINES), askLogs()) }, 'Show more')
  const linesBox = h('div')
  stream.append(linesBox, older)
  const streamHead = h('h2')
  const views = h('div.tel-views')
  const right = h('div.tel-right', views, h('section.card.tel-about-card', { 'aria-label': 'The chosen span' }, side), h('section.card.tel-stream', { 'aria-label': 'Logs' }, h('header', streamHead), stream))
  const body = h('div.tel-trace-body.tel-no-lines', h('section.card.tel-fall-card', { 'aria-label': 'Spans over time' }, fall.box, none, nextTo && h('footer.tel-foot', nextTo)), right)
  // What is wanted seldom.
  const menu = h('div.card.tel-more', { popover: 'auto', id: `tel-more-${id}` }, [['Slowest path', () => showPath()], ['Metrics, traces and logs of this time', () => showTime()]].map(([says, does]) =>
    h('button.row.who', { type: 'button', onclick: () => (menu.hidePopover(), does()) }, says)))
  const more = h('button.tel-arrow', { type: 'button', 'aria-label': 'More', 'data-tip': 'More', popovertarget: menu.id }, '⋯')
  const box = root('tel-whole', praetorium.touch)
  const page = h('div.tel-trace', h('header.tel-trace-head', h('button.pill.tel-back', { type: 'button', onclick: back }, '← Go back'), title, about, h('div.tel-trace-tools', typed ? text : null, steps, tools, more, menu)), away, body)
  box.append(page)
  element.append(box)

  let failedToAsk = false
  const wrong = (error) => ((failedToAsk = true), (away.hidden = false), say(away, error.message))
  it.onAway((message) => {
    away.hidden = !message
    say(away, message)
    // What could not be asked meanwhile is asked again.
    if (!message && failedToAsk && whole) (failedToAsk = false), grown()
  })

  const length = () => [0, Math.max(1, Number(BigInt(whole.ended) - BigInt(whole.began)))]
  const isOpen = (key) => (only ? !shut.has(key) : open.has(key))
  const rows = () => load.spans.rows({ open: isOpen, from: part?.[0], to: part?.[1], only: only?.all }).map((row) => (row.span ? { ...row, own: load.spans.own(row.span), marks: load.spans.marks.get(row.key), hit: only?.ids.has(row.key), origin: origins.has(row.key) } : row))
  let seen = []
  /** What the bars in sight have to tell is asked for when the hand rests, and one question at a time. */
  let asking = null
  let wanted = []
  function tells(ids) {
    wanted = ids
    asking ??= new Promise((go) => setTimeout(go, 60)).then(() => load.tells(wanted)).then((more) => ((asking = null), more && (draw(), whole.spans === 1 && drawLines())), (error) => ((asking = null), wrong(error)))
  }
  function draw() {
    if (!load.spans || !box.isConnected) return
    seen = rows()
    const [from, to] = part ?? length()
    const given = { from, to, whole: length(), colours, moment }
    none.hidden = seen.length > 0
    fall.box.hidden = !seen.length
    if (!seen.length) put(none, nothing(only ? 'No span matches' : part ? 'No span ran in this time' : 'No spans here'))
    fall.draw({ ...given, rows: seen, chosen, marks: path })
    page.classList.toggle('tel-single', whole.spans === 1)
    drawTools()
  }
  function drawHead() {
    const at = now()
    const running = whole.name === null && at - msOf(whole.ended) < 120_000
    say(title, whole.name ?? (running ? 'Still running' : 'Trace without its first span'))
    put(about, running ? glyph('live') : null, h('span', many(whole.spans, 'span')), running ? h('span', `for ${lasts(at - msOf(whole.began))} or more`) : null)
  }
  function showTime() {
    const [from, to] = [msOf(whole.began), msOf(whole.ended)]
    const room = Math.max(1000, Math.round((to - from) * 0.02))
    praetorium.set({ trace: '', at: '', line: '', from: String(from - room), to: String(to + room) })
  }
  /** Drawn only when something in it changes, so that a button stays under the finger. */
  let drawn = ''
  function drawTools() {
    const hits = only?.is === 'text' ? found() : []
    const [nth, bad] = [hits.indexOf(chosen), failed.indexOf(chosen)]
    const is = JSON.stringify([whole.errors, whole.spans, only?.is, only?.total, hits.length, nth, bad, !!path, !!part, lines.length, most, view, failed.length])
    if (is === drawn) return
    drawn = is
    const turn = (on, says, does) => h('button.pill.tight', { type: 'button', 'aria-pressed': String(on), onclick: does }, says)
    const arrow = (says, name, does, off = false) => h('button.tel-arrow', { type: 'button', 'aria-label': name, 'data-tip': name, disabled: off, onclick: does }, says)
    put(views, lines.length && whole.spans > 1 ? choice('View', [['span', 'Span'], ['logs', `Logs ${lines.length < most ? count(lines.length) : `${count(most)}+`}`]], view, (value) => {
      view = value
      right.classList.toggle('tel-on-lines', view === 'logs')
      drawTools()
      markLines()
    }) : null)
    more.hidden = whole.spans < 2
    put(tools,
      part ? h('button.pill.tight.on', { type: 'button', onclick: () => shows(null) }, 'All of the time ×') : null,
      path ? h('button.pill.tight.on', { type: 'button', onclick: showPath }, 'Slowest path ×') : null,
      whole.errors ? h('span.tel-stepper', arrow('‹', 'The failed span before', () => go(failed, -1), !failed.length), turn(only?.is === 'failed', [glyph('failed'), `${bad < 0 ? '' : `${count(bad + 1)} of `}${count(whole.errors)} failed`], showFailed), arrow('›', 'The next failed span', () => go(failed, 1), !failed.length)) : null,
      whole.spans > 1 ? h('span.tel-stepper', arrow(folds(false), 'Fold all', foldAll), arrow(folds(true), load.large ? 'Unfold what is in sight' : 'Unfold all', unfoldAll)) : null)
    put(steps, only?.is === 'text' ? h('span.tel-stepper', arrow('‹', 'The one before', () => go(hits, -1), !hits.length),
      h('span.quiet.small', hits.length ? `${nth < 0 ? '–' : count(nth + 1)} of ${hits.length < only.total ? `the first ${count(hits.length)} of ${count(only.total)}` : count(hits.length)}` : 'none'),
      arrow('›', 'The next one', () => go(hits, 1), !hits.length)) : null)
  }
  let view = 'span'

  /** What stands beside the waterfall is drawn anew only when something else is chosen, or it has grown. */
  let told = ''
  function drawAbout() {
    const spans = load.spans
    const span = spans.all.get(chosen)
    const group = span ? null : seen.find((row) => row.key === chosen)?.group
    const is = JSON.stringify([chosen, line, span?.took, span?.n, spans.loaded.has(chosen), group?.n, part && !!group, colours.size])
    if (is === told) return
    const other = told && JSON.parse(told)[0] !== chosen
    told = is
    const given = { it, values, spans, whole: length(), colours, line, zero: whole.began, chooses: (one) => choose(one), goes: (trace, span) => praetorium.set(traceWords(trace, msOf(whole.began) - BEFORE, span)), isStill: () => told === is, alone: whole.spans === 1 }
    if (span) aboutSpan(side, span, given)
    else if (group) aboutGroup(side, group, given)
    else put(side, nothing('Choose a span'))
    if (other) side.scrollTop = 0
  }

  /** Whatever is unfolded and not here yet is fetched, and what is below it when that is unfolded too. */
  async function fetchOpen() {
    for (;;) {
      const lack = only ? [] : rows().filter((row) => row.waits).map((row) => row.waits)
      if (!lack.length) return
      await Promise.all(lack.map(load.level))
    }
  }
  const settle = () => fetchOpen().then(() => (draw(), drawAbout()), wrong)

  /** Chooses a span or a group, unfolds what it lies in, and brings it into sight. */
  async function choose(key, { keeps = false, mine = '' } = {}) {
    const other = key !== chosen
    chosen = key
    if (other && !keeps) (line = ''), (moment = null)
    draw()
    drawAbout()
    markLines()
    try {
      const isGroup = !load.spans.all.has(key) && seen.some((row) => row.key === key)
      if (!isGroup) {
        await load.reach([key])
        for (const one of load.spans.way(key)) open.add(one), shut.delete(one)
        await Promise.all([...load.spans.way(key), key].map(load.level))
        if (chosen !== key) return
        for (const one of load.spans.opens(key)) open.add(one), shut.delete(one)
      }
      if (only && !isGroup && !only.all.has(key)) only = null
      const span = load.spans.all.get(key)
      // What lies outside of the time that is shown would not be seen.
      if (part && span && (span.at > part[1] || span.at + span.took < part[0])) part = null, askLogs()
    } catch (error) {
      wrong(error)
    }
    draw()
    drawAbout()
    fall.show(key)
    at = load.spans.all.has(key) ? key : ''
    if (mine !== 'word') praetorium.set({ at, line }, { step: false })
  }
  function fold(key) {
    const set = only ? shut : open
    if (!set.delete(key)) set.add(key)
    draw()
    settle()
  }

  async function shows(from, to) {
    part = from === null ? null : [from, to]
    // The old group counts belong to the previous range. Mark those levels as loading before drawing.
    const loading = load.large && load.shows(from, to)
    draw()
    askLogs()
    if (!loading) return
    await loading.catch(wrong)
    settle()
  }

  /** The found spans by the time they began. */
  const found = () => (only ? [...only.ids].filter((one) => load.spans.all.has(one)).sort((a, b) => load.spans.all.get(a).at - load.spans.all.get(b).at) : [])
  function go(all, by) {
    const at = all.indexOf(chosen)
    const next = at < 0 ? (by > 0 ? 0 : all.length - 1) : (at + by + all.length) % all.length
    if (all[next]) choose(all[next])
  }
  function foldAll() {
    open.clear()
    shut = new Set(only ? rows().map((row) => row.key) : [])
    draw()
  }
  /** All of a small trace; of a large one what is in sight, since nobody could look at the rest. */
  async function unfoldAll() {
    shut.clear()
    const { spans } = load
    if (load.large) for (const key of fall.seen()) open.add(key)
    else for (const one of spans.all.values()) {
      open.add(one.id)
      for (const { group } of spans.level(one.id)) if (group) open.add(group.key)
    }
    draw()
    await settle()
  }
  /** Shows only some spans and what they lie in. */
  async function showOnly(is, ids, total) {
    await load.reach(ids)
    shut = new Set()
    only = { is, ids: new Set(ids), total, all: new Set(ids.flatMap((one) => [...load.spans.way(one), one])) }
    for (const one of load.spans.missing) if (load.spans.under(one).some((span) => only.all.has(span.id))) only.all.add(one)
    draw()
    if (ids.length && !only.ids.has(chosen)) await choose(found()[0])
    else fall.show(chosen)
  }
  /** Back to all spans, with the chosen one in sight. */
  function showAll() {
    only = null
    draw()
    if (chosen) choose(chosen, { keeps: true })
  }
  function showFailed() {
    text.value = ''
    if (only?.is === 'failed') return showAll()
    showOnly('failed', failed, whole.errors).catch(wrong)
  }
  let turn = 0
  async function finds(says) {
    const mine = ++turn
    if (!says) return only?.is === 'text' && showAll()
    try {
      const { ids, total } = await load.search(says)
      if (mine === turn) await showOnly('text', ids.slice(0, FOUND), total)
    } catch (error) {
      wrong(error)
    }
  }
  /** From the top down, each time into what the span above waited for the longest, until it is the span itself or many equal
      ones together. */
  async function showPath() {
    if (path) return (path = null), draw()
    const { spans } = load
    try {
      let span = spans.tops.toSorted((a, b) => b.took - a.took)[0]
      const way = [span.id]
      for (;;) {
        await load.level(span.id)
        const [most] = shares(span, spans.under(span.id))
        if (!most || most.own || way.includes(most.most.id)) break
        open.add(span.id)
        const group = spans.groupOf(most.most.id)
        if (group) {
          way.push(group.key)
          if (most.mostTime * 2 < most.time) break
          open.add(group.key)
        }
        span = most.most
        way.push(span.id)
      }
      if (only) (only = null), (text.value = '')
      path = new Set(way)
      draw()
      choose(way.at(-1))
    } catch (error) {
      wrong(error)
    }
  }

  let most = LINES
  function askLogs() {
    if (!whole) return
    const zero = msOf(whole.began)
    it.live('logs', 'trace_logs', { table: it.logs, trace: id, since, span: '', limit: most, from: part ? zero + Math.floor(part[0] / 1e6) : 0, to: part ? zero + Math.ceil(part[1] / 1e6) : 0 }, ({ rows }) => {
      lines = rows
      older.hidden = rows.length < most
      load.reach([...new Set(rows.map((one) => one.span).filter(Boolean))]).then(drawLines, wrong)
      drawLines()
      drawTools()
    }, () => {})
  }
  const lineKey = (one) => `${one.at} ${one.span ?? ''}`
  /** Of a single span what happened within it stands among its lines of the log. */
  const within = () => (!whole || whole.spans > 1 ? [] : [...load.spans.marks.values()].flat().filter((one) => one.is === 'event').map((one) => ({ at: String(BigInt(whole.began) + BigInt(one.at)), body: one.name, grade: one.bad ? 17 : 0, event: true })))
  function drawLines() {
    const all = [...lines, ...within()].sort((a, b) => (BigInt(a.at) < BigInt(b.at) ? -1 : 1))
    body.classList.toggle('tel-no-lines', !all.length && !part)
    put(streamHead, whole.spans === 1 ? 'What happened' : 'Logs', whole.spans === 1 ? null : h('span.quiet.small', lines.length < most ? count(lines.length) : `the first ${count(most)}`))
    if (!all.length) return (linesBox.is = undefined), put(linesBox, nothing(part ? 'No log line in this time' : 'No log lines'))
    fill(linesBox, all, logKey, (one) => {
      const span = whole.spans > 1 && load.spans.all.get(one.span)
      return h('button.tel-line.row.tel-trace-log', { type: 'button', 'data-span': one.span ?? '', 'data-line': one.at, disabled: one.event, onclick: () => ofLine(one) },
        h('time.small.quiet', momentOf(Number(BigInt(one.at) - BigInt(whole.began)), length()[1])), glyph(stateOf(one.grade)),
        h('span.tel-said', h('span.lines', one.body || 'no text'), span ? h('span.small.quiet.tel-trace-log-of', colours.size > 1 ? h('i.tel-point', { style: `--colour:${colours.get(span.service) ?? 'var(--ash)'}` }) : null, h('span.cut', span.name)) : null))
    }, (one) => JSON.stringify([one.at, load.spans.all.get(one.span)?.name, colours.size]))
    markLines()
  }
  /** The lines of the chosen span stand out, and the first of them is in sight. */
  function markLines(bring = true) {
    let first = null
    for (const row of linesBox.children) {
      const is = !!chosen && row.dataset?.span === chosen
      row.classList?.toggle('tel-of', is)
      if (is && row.dataset.line === line) row.setAttribute('aria-current', 'true')
      else row.removeAttribute?.('aria-current')
      if (is && (!first || row.dataset.line === line)) first = row
    }
    if (!first || !bring || stream.matches(':hover')) return
    const [a, b] = [first.getBoundingClientRect(), stream.getBoundingClientRect()]
    if (b.height && (a.top < b.top || a.bottom > b.bottom)) stream.scrollTop += a.top - b.top - b.height / 3
  }
  function ofLine(one) {
    line = String(one.at)
    moment = Number(BigInt(one.at) - BigInt(whole.began))
    if (one.span) return choose(one.span, { keeps: true })
    draw()
    told = lineKey(one)
    put(side, logLine(it, one, { opened: true }))
  }

  /** Unfolds from the top as long as all of it is seen at once. A single one is always unfolded: below it is what one came for. */
  async function unfold() {
    const { spans } = load
    const room = roomy()
    let level = spans.tops
    for (let rows = level.length; level.length; ) {
      const n = level.reduce((sum, one) => sum + spans.count(one.id), 0)
      if (!n || (load.large && level.length > 1 && rows + n > room)) return
      await Promise.all(level.map((one) => load.level(one.id)))
      const next = level.flatMap((one) => spans.level(one.id))
      if (level.length > 1 && rows + next.length > room) return
      for (const one of level) if (spans.count(one.id)) open.add(one.id)
      draw()
      rows += next.length
      level = next.flatMap(({ span }) => span ?? [])
    }
  }
  const roomy = () => Math.max(8, Math.floor((fall.list.clientHeight || 400) / fall.high()))
  const nameServices = async () => {
    services = await load.services()
    colours = coloursOf(services)
    drawHead()
  }
  async function findFailed() {
    failed = await load.failed()
    await load.reach(failed)
    const above = new Set(failed.flatMap((one) => load.spans.way(one)))
    origins = new Set(failed.filter((one) => !above.has(one)))
  }
  async function begins() {
    try {
      await load.top(whole)
      nameServices().then(draw, wrong)
      draw()
      // A single one has no bar that would ask.
      if (whole.spans === 1) tells([...load.spans.all.keys()])
      askLogs()
      await findFailed()
      const first = at || ([...origins][0] ?? load.spans.tops[0]?.id)
      if (line) moment = Number(BigInt(line) - BigInt(whole.began))
      const unfolds = saved ? settle() : unfold()
      if (first) await choose(first, { keeps: true, mine: 'word' })
      await unfolds
      draw()
      fall.show(chosen)
    } catch (error) {
      wrong(error)
    }
  }
  async function grown() {
    try {
      await load.top(whole)
      await nameServices()
      await findFailed()
      await fetchOpen()
      draw()
      drawAbout()
    } catch (error) {
      wrong(error)
    }
  }

  let saved = false
  praetorium.keep(`trace ${id}`, {
    save: () => ({ open: [...open].slice(0, 500), part, view }),
    load(was) {
      if (!was || whole) return
      saved = true
      ;[open, part, view] = [new Set(was.open), was.part, was.view]
      right.classList.toggle('tel-on-lines', view === 'logs')
    },
  })
  it.live('whole', 'traces_whole', { table: values.table, ids: [id], since }, ({ rows }) => {
    if (!rows.length) return put(body, nothing('This trace is not in the store, or not any more'))
    const was = whole
    whole = rows[0]
    drawHead()
    if (!was) begins()
    else if (was.spans !== whole.spans || was.ended !== whole.ended) grown()
  })
  return {
    /** Other words of the page: another span of the same trace is asked for. */
    change(words) {
      if (!whole || (words.at === at && words.line === line)) return drawTools()
      line = words.line
      moment = line ? Number(BigInt(line) - BigInt(whole.began)) : null
      if (words.at) choose(words.at, { keeps: true, mine: 'word' })
    },
    end() {
      clearTimeout(typing)
      fall.end()
      it.end()
    },
  }
}
