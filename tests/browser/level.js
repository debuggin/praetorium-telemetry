/** What is not level on a page of the plugin, as sentences; it runs in the browser. */
export function uneven() {
  const wrong = []
  const box = (element) => element.getBoundingClientRect()
  const near = (a, b) => Math.abs(a - b) <= 1
  const all = (what, inside = document) => [...inside.querySelectorAll(what)].filter((one) => box(one).height && !one.closest('[hidden]'))
  const same = (values, says) => values.every((one) => near(one, values[0])) || wrong.push(`${says}: ${values.map(Math.round).join(', ')}`)
  const page = document.querySelector('.tel-page')
  if (page) {
    // One grid: every card begins and ends where a column of the metrics does.
    const grid = document.querySelector('.tel-metrics')
    const { left } = box(grid)
    const wide = getComputedStyle(grid).gridTemplateColumns.split(' ').map(parseFloat)
    const begins = wide.map((_, n) => left + wide.slice(0, n).reduce((sum, one) => sum + one + 12, 0))
    const ends = begins.map((at, n) => at + wide[n])
    const services = all('.tel-page > .tel-services > *')
    // Fewer services than columns share the whole width.
    if (services.length && services.length < wide.length) {
      same(services.map((card) => box(card).width), 'widths of the services')
      same([box(services[0]).left, left], 'where the first service begins')
      same([box(services.at(-1)).right, ends.at(-1)], 'where the last service ends')
    }
    for (const card of all(`${services.length < wide.length ? '' : '.tel-service, '}.tel-metric, .tel-page > .tel-two > .tel-card`)) {
      if (!begins.some((at) => near(at, box(card).left))) wrong.push(`a card begins at ${box(card).left}, between columns`)
      if (!ends.some((at) => near(at, box(card).right))) wrong.push(`a card ends at ${box(card).right}, between columns`)
    }
    // No place is empty before the last card.
    const places = all('.tel-place').map(box)
    places.forEach((one, n) => {
      if (!near(one.left, begins[n % wide.length])) wrong.push(`the card ${n} leaves a place empty before it`)
      if (n % wide.length && !near(one.top, places[n - 1].top)) wrong.push(`the card ${n} stands in another row than the one before it`)
    })
    // One form: in a row of cards all parts begin level, and the last rows of all end where their cards do.
    const rows = new Map()
    for (const card of all('.tel-metric')) rows.set(Math.round(box(card).top), [...(rows.get(Math.round(box(card).top)) ?? []), card])
    for (const [top, cards] of rows) {
      same(cards.map((card) => box(card).height), `heights of the cards at ${top}`)
      for (const part of ['header', '.tel-chart']) same(cards.flatMap((card) => all(part, card)).map((one) => box(one).top), `tops of ${part} at ${top}`)
      for (const card of cards) for (const legend of all('.tel-legend', card)) {
        const blank = box(card).bottom - box(legend).bottom - parseFloat(getComputedStyle(card).paddingBottom) - 1
        if (blank > 1) wrong.push(`${card.querySelector('header').textContent} has ${Math.round(blank)} blank below its last row`)
      }
    }
    if (page.scrollWidth > page.clientWidth) wrong.push('the page is wider than its place')
  }
  for (const legend of all('.tel-legend')) {
    const keys = all('.tel-key:not(span)', legend)
    const columns = Map.groupBy(keys, (key) => Math.round(box(key).left))
    for (const some of columns.values()) {
      same(some.map((key) => box(key.children[1]).left), 'where names begin')
      same(some.filter((key) => box(key.children[2]).width).map((key) => box(key.children[2]).right), 'where values end')
    }
    for (const key of keys) {
      const [, name, value] = key.children
      if (!box(value).width) continue // the narrowest cards have no room for values
      if (box(name).right > box(value).left + 0.5) wrong.push(`${name.textContent} runs into its value`)
      if (value.scrollWidth > value.clientWidth + 1) wrong.push(`the value ${value.textContent} is cut`)
    }
    const chart = legend.parentElement.querySelector('.tel-chart')
    if (box(chart).bottom > box(legend).top + 0.5) wrong.push('a curve runs into the names')
    if (page && legend.scrollHeight > legend.clientHeight + 1) wrong.push('names of lines are out of sight')
  }
  // No letters of a scale are cut, and none stand on each other.
  for (const chart of all('.tel-chart')) {
    const letters = all('text', chart).map(box)
    for (const one of letters) if (one.top < box(chart).top - 1 || one.bottom > box(chart).bottom + 1 || one.right > box(chart).right + 1) wrong.push('letters of a scale are cut')
    letters.forEach((a, n) => letters.slice(n + 1).forEach((b) => a.left < b.right && b.left < a.right && a.top < b.bottom - 2 && b.top < a.bottom - 2 && wrong.push('letters of a scale stand on each other')))
  }
  return [...new Set(wrong)]
}
