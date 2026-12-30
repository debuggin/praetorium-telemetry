import { timeLabels, timeX } from './chart.js'
import { h, s } from './dom.js'
import { count, lasts, many, short, when } from './words.js'

// The same ramp as the key. Praetorium reverses the tones on paper.
const tones = ['var(--ash)', 'var(--tone-5)', 'var(--tone-3)', 'var(--tone-2)', 'color-mix(in oklab, var(--tone-1), var(--ink) 50%)']
function colour(n, peak) {
  const at = (tones.length - 1) * n / peak
  const i = Math.floor(at)
  return at === i ? tones[i] : `color-mix(in oklab, ${tones[i]}, ${tones[i + 1]} ${(at - i) * 100}%)`
}

export function heatmap(box, { pick, detail }) {
  const plot = h('div.tel-chart.tel-heat')
  const info = h('div.tel-reading.small')
  const scale = h('i')
  scale.style.background = `linear-gradient(to right in oklab, ${tones.join(',')})`
  const key = h('div.tel-scale.small.quiet')
  box.append(plot, key, info)
  let grid, selected, drag, point, hover
  const see = new ResizeObserver(draw)
  see.observe(plot)

  function draw() {
    const width = plot.clientWidth
    const height = plot.clientHeight
    if (!grid || !width || !height) return
    const { ranges, steps, peak, from, to, step, metric } = grid
    const ms = step * 1000
    // Keep exact bounds in their original unit. Rounding can give adjacent rows the same name.
    const unit = metric.unit === '1' ? '' : metric.unit.replace(/[{}]/g, '')
    const says = (n) => unit ? `${n} ${unit}` : String(n)
    const labels = ranges.map(({ low, high }) => high === Infinity ? low === -Infinity ? 'All' : `> ${says(low)}` : `≤ ${says(high)}`)
    const top = 10
    const bottom = height - 20
    const row = (bottom - top) / ranges.length
    const y = (i) => top + row * i
    const svg = s('svg', { width, height, role: 'img', 'aria-label': `${metric.name}, measurements per ${lasts(ms)}` })
    const stride = Math.ceil(16 / row)
    // Measure the labels in the font the browser actually uses, including the larger type on touch screens.
    const ticks = s('g')
    const last = ranges.length - 1
    labels.forEach((label, i) => {
      if (i === 0 || i === last || (i % stride === 0 && i + stride <= last)) {
        ticks.append(s('text', { y: y(i + 0.5) + 4, 'text-anchor': 'end' }, label))
      }
    })
    const number = s('text', {}, count(peak))
    svg.append(ticks, number)
    plot.replaceChildren(svg)
    const left = 10 + Math.ceil(ticks.getBBox().width)
    const digits = Math.ceil(number.getComputedTextLength())
    number.remove()
    ticks.setAttribute('transform', `translate(${left - 7} 0)`)
    const right = width - (detail ? width / 4 : 10)
    const x = (at) => timeX(at, grid, width, left, width - right)
    const bars = s('g', { class: 'tel-spread' })
    const marker = s('g', { 'pointer-events': 'none' })
    const cell = (at, i, n) => {
      const start = Math.max(left, x(at))
      const w = Math.min(right, x(at + ms)) - start
      // A hairline takes at most a quarter of a cell. Narrow columns touch.
      const gap = w / 4 >= 1 ? 1 : 0
      return s('rect', { x: start, y: y(i), width: w - gap, height: row - Math.min(1, row / 4),
        fill: n ? colour(n, peak) : 'none', 'shape-rendering': 'crispEdges' })
    }
    ranges.forEach(({ key }, i) => {
      for (const [at, { cells }] of steps) {
        const n = cells.get(key)
        if (n) svg.append(cell(at, i, n))
      }
    })
    timeLabels(svg, grid, x, width, height)
    svg.append(marker, bars)
    const caption = h('span')
    key.replaceChildren(caption, h('span.push', peak ? '1' : '0'), scale, count(peak))

    function show(at, index) {
      const { total = 0, cells } = steps.get(at) ?? {}
      marker.replaceChildren()
      const time = when(at, to)
      const range = ranges[index]
      // Leave both footer rows in place while pointing, even on a narrow card.
      caption.textContent = range ? time : `Per ${lasts(ms)}`
      if (range) {
        const { low, high } = range
        const n = cells?.get(range.key) ?? 0
        const label = low === -Infinity || high === Infinity ? labels[index] : `${says(low)} – ${says(high)}`
        info.replaceChildren(h('span', label), h('b.push', total ? `${count(n)} of ${count(total)} · ${short(100 * n / total)}%` : 'No values'))
        const mark = cell(at, index)
        mark.setAttribute('stroke', 'var(--ink)')
        marker.append(mark)
      } else info.replaceChildren(time, h('span.push', many(total, 'measurement')))
      if (!detail) return
      const start = Math.max(left, x(at))
      marker.prepend(s('rect', { x: start, width: Math.min(right, x(at + ms)) - start, y: top, height: bottom - top, fill: 'var(--ink)', opacity: 0.14 }))
      const most = Math.max(1, ...cells?.values() ?? [])
      const space = width - right - 16
      const numbers = stride === 1 && digits < space / 2
      const length = space - (numbers ? digits : 0)
      bars.replaceChildren()
      ranges.forEach(({ key }, i) => {
        const n = cells?.get(key) ?? 0
        if (!n) return
        bars.append(s('rect', { x: right + 10, y: y(i + 0.2), width: length * n / most, height: row * 0.6, fill: colour(n, peak) }))
        if (numbers) bars.append(s('text', { x: width, y: y(i + 0.5) + 4, 'text-anchor': 'end' }, count(n)))
      })
    }
    const latest = steps.size ? Math.max(...steps.keys()) : Math.floor((to - 1) / ms) * ms
    if (selected && (selected.at + ms <= from || selected.at >= to || ranges[selected.index]?.key !== selected.key)) selected = null
    const restore = () => show(selected?.at ?? latest, selected?.index)
    point = (event, save) => {
      const area = plot.getBoundingClientRect()
      const px = (event.clientX - area.left) * width / area.width
      const py = (event.clientY - area.top) * height / area.height
      const time = Math.min(to - 1, Math.max(from, from + (px - left) / (right - left) * (to - from)))
      if (drag) {
        const start = x(drag)
        marker.replaceChildren(s('rect', { x: Math.min(start, x(time)), y: top, width: Math.abs(x(time) - start), height: bottom - top, fill: 'var(--steel)', opacity: 0.25 }))
      } else if (px >= left && px < right && py >= top && py < bottom) {
        const at = Math.floor(time / ms) * ms
        const index = Math.floor((py - top) / row)
        show(at, index)
        if (save) selected = { at, index, key: ranges[index].key }
      } else restore()
      return time
    }
    plot.onpointerleave = () => {
      hover = null
      if (!drag) restore()
    }
    if (hover) point(hover)
    else restore()
  }
  plot.onpointermove = (event) => point?.(hover = event)
  plot.onpointerdown = (event) => {
    if (event.button || !point) return
    const time = point(event, true)
    if (pick && event.pointerType !== 'touch') {
      plot.setPointerCapture(event.pointerId)
      drag = time
    }
  }
  plot.onpointerup = (event) => {
    if (!drag) return
    const end = point(event)
    const start = drag
    drag = null
    if (Math.abs(end - start) > (grid.to - grid.from) * 6 / plot.clientWidth) pick(Math.floor(Math.min(start, end)), Math.ceil(Math.max(start, end)))
    else point(event, true)
  }
  plot.onpointercancel = () => ((drag = null), draw())
  return {
    draw(next) {
      if (next.step !== grid?.step) selected = null
      grid = next
      draw()
    },
    end: () => see.disconnect(),
  }
}
