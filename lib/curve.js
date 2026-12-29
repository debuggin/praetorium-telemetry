// A metric in its place: its name, its value now or under the pointer, and its curve.
import { chart, drawnOf, OLD } from './chart.js'
import { h, nothing, say } from './dom.js'
import { linesOf, stepFor, unitOfLines, valueOf, valuesOf } from './metrics.js'
import { endsOf, now } from './store.js'
import { when } from './words.js'

/** The lines to draw: those that are heard last, and of them the largest. */
export function chosen(lines) {
  const last = (line) => line.points.at(-1)
  const all = lines.filter((line) => line.points.length)
  const newest = Math.max(0, ...all.map((line) => last(line)[0]))
  const recent = (line) => newest - last(line)[0] < 120_000
  const best = new Set(all.toSorted((a, b) => recent(b) - recent(a) || last(b)[1] - last(a)[1]).slice(0, drawnOf(all.length)))
  return [...all.filter((line) => best.has(line)), ...all.filter((line) => !best.has(line))]
}

export function curveHead() {
  const [value, about] = [h('b.tel-value'), h('span.quiet.small')]
  return { value, about, row: h('p.tel-now', value, about) }
}

/** Draws one metric into a box and keeps it live. `head.value` is where the value of one line alone goes, `head.about` says
    of when the last ones are, if they are old; `about(line)` says more of each line. */
export function curve(box, store, name, { head = {}, pick, about, told } = {}) {
  const place = h('div.tel-curve')
  box.append(place)
  let last = null
  let looked = null
  const what = chart(place, {
    pick, about, number: !!head.value,
    points: (at) => {
      if (!at || !head.value) return value()
      if (at.lines.length !== 1) return
      say(head.value, valueOf(looked.metric, at.lines[0].value))
      say(head.about, '')
    },
  })
  function value() {
    if (!last) return
    const { lines, live, to } = last
    const newest = Math.max(...lines.map((line) => line.points.at(-1)[0]))
    if (head.value) say(head.value, lines.length === 1 ? valueOf(looked.metric, lines[0].points.at(-1)[1]) : '')
    if (head.about) say(head.about, lines.length && live && to - newest > OLD ? `at ${when(newest, to, false)}` : '')
  }
  let empty = null
  function draw(rows) {
    const { metric, time, step } = looked
    const at = now()
    const ends = endsOf(time, at)
    // The first step of a time that moves on is cut, so it says less than was measured.
    const lines = chosen(linesOf(metric, rows, step).map((line) => ({ ...line, points: line.points.filter((point) => point[0] >= ends.from) })))
    last = { lines, live: time.live, ...ends }
    told?.(lines)
    empty?.remove()
    empty = lines.length ? null : nothing('No values in this time')
    place.hidden = !lines.length
    if (empty) box.append(empty)
    what.draw({ lines, ...ends, step, live: time.live, by: unitOfLines(metric).startsWith('By') ? 1024 : 10, says: (value) => valueOf(metric, value), label: metric.name })
    value()
  }
  let rows = null
  // Time goes on, also where nothing comes any more.
  const tick = setInterval(() => rows && looked.time.live && draw(rows), 5000)
  return {
    ask(metric, time, { service = '', label = '' } = {}) {
      const step = stepFor(time.span)
      looked = { metric, time, step }
      const limit = 20_000
      store.live(name, 'metric', valuesOf(metric, { ...time, service, label, step, limit }), (answer) => draw((rows = answer.rows)), (message) => {
        if (rows) return
        empty?.remove()
        box.append((empty = nothing(message, true)))
        place.hidden = true
      })
    },
    end() {
      clearInterval(tick)
      store.stop(name)
      what.end()
    },
  }
}
