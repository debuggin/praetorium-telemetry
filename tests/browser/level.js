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
    for (const card of all('.tel-service, .tel-metric, .tel-card')) {
      if (!begins.some((at) => near(at, box(card).left))) wrong.push(`a card begins at ${box(card).left}, between columns`)
      if (!ends.some((at) => near(at, box(card).right))) wrong.push(`a card ends at ${box(card).right}, between columns`)
    }
    // One form: in a row of cards all parts stand level.
    const rows = new Map()
    for (const card of all('.tel-metric')) rows.set(Math.round(box(card).top), [...(rows.get(Math.round(box(card).top)) ?? []), card])
    for (const [top, cards] of rows) {
      same(cards.map((card) => box(card).height), `heights of the cards at ${top}`)
      for (const part of ['header', '.tel-chart', '.tel-legend']) same(cards.flatMap((card) => all(part, card)).map((one) => box(one).top), `tops of ${part} at ${top}`)
      same(cards.flatMap((card) => all('.tel-chart', card)).map((one) => box(one).height), `heights of the curves at ${top}`)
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
