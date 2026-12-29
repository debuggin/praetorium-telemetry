// The traces of the invented shop, and what a store answers when it is asked for them.
const MS = 1_000_000
export const BEGAN = 1_767_000_000_000

/** `[name, service, at, took, more, below]`, the times in milliseconds from the beginning of the trace. */
function spansOf(tree) {
  const all = []
  const add = ([name, service, at, took, more = {}, below = []], parent) => {
    const id = more.id ?? `s${all.length}`
    all.push({ id, parent, name, service, began: BigInt(BEGAN) * 1_000_000n + BigInt(Math.round(at * MS)), took: Math.round(took * MS), status: more.failed ? 'STATUS_CODE_ERROR' : 'STATUS_CODE_OK', message: more.failed ?? '', attributes: more.attributes ?? {} })
    for (const one of below) add(one, id)
  }
  add(tree, null)
  return all
}
const LONG = 'reconcile_every_reservation_of_the_warehouse_with_what_the_shelves_say_they_hold'
/** Names that are long, one below the other. */
const deep = (n, at, took) => [`${LONG}_${n}`, 'shop.stock', at, took, { id: `deep${n}` }, n < 18 ? [deep(n + 1, at + 1, took - 2)] : []]

export const TRACES = {
  one: spansOf(['GET /health', 'shop.web', 0, 36, { attributes: { 'http.route': '/health' } }]),
  checkout: spansOf(['POST /checkout', 'shop.web', 0, 1000, { id: 'root', attributes: { 'http.route': '/checkout', 'http.request.method': 'POST' } }, [
    ['read the basket', 'shop.checkout', 10, 90, { id: 'basket' }],
    ['ask the stock', 'shop.stock', 100, 500, { id: 'stock' }, [
      ...Array.from({ length: 60 }, (_, n) => ['look up an item', 'shop.stock', 110 + n * 8, n === 41 ? 7.5 : 5, { id: `item${n}`, attributes: { 'item.id': 5000 + n } }]),
      ['read the shelf', 'shop.stock', 591, 4, { id: 'shelf0' }], ['read the shelf', 'shop.stock', 596, 3, { id: 'shelf1' }]]],
    ['take the money', 'shop.payments', 610, 300, { id: 'pay', failed: 'The bank did not answer' }, [
      ['ask the bank', 'shop.payments', 620, 280, { id: 'bank', failed: 'No answer after 280 ms', attributes: { 'peer.name': 'bank.example', 'retry.count': 2, request: '{"amount":42,"currency":"EUR"}' } }]]],
    deep(0, 20, 60),
    ...Array.from({ length: 12 }, (_, n) => [`write part ${n} of the receipt`, 'shop.mail', 915 + n * 5, 4, { id: `receipt${n}` }]),
  ]]),
  // More than is asked for whole, and one level of it that is too large as well.
  import: spansOf(['nightly import', 'nightly.import', 0, 60_000, { id: 'root' }, [
    ['read the file', 'nightly.import', 0, 1000, { id: 'read' }],
    ['write the rows', 'nightly.import', 1000, 58_000, { id: 'write' }, Array.from({ length: 12_000 }, (_, n) => ['write a row', 'nightly.import', 1000 + n * 4.8, 1 + (n % 97) / 50, { id: `row${n}` }])],
    ['check it', 'nightly.import', 59_100, 800, { id: 'check' }, Array.from({ length: 30 }, (_, n) => [`rule ${n}`, 'nightly.import', 59_100 + n * 20, 18, { id: `rule${n}`, failed: n === 7 ? '3 rows have no price' : undefined }])],
  ]]),
}
/** What the programs wrote while they ran. */
const line = (span, at, body, grade = 9) => ({ at: String(BigInt(BEGAN) * 1_000_000n + BigInt(Math.round(at * MS))), service: 'shop.payments', level: grade > 16 ? 'ERROR' : 'INFO', grade, body, trace: 'checkout', span })
const LOGS = {
  one: [{ ...line('s0', 30, 'All is well'), trace: 'one', service: 'shop.web' }],
  none: [{ at: '5', service: 'shop.stock', level: 'INFO', grade: 9, body: 'A line of no trace', trace: '', span: '' }],
  checkout: [line('basket', 20, 'The basket has 60 items'), line('bank', 630, 'Asking the bank'), line('bank', 899, 'The bank did not answer, so nothing was taken', 17), line('root', 995, 'Told the customer to try again')] }

const eventsOf = (one, trace) => (one.id === 'bank' ? [{ name: 'asked again', time: String(one.began + 90_000_000n), attributes: { attempt: 2 } }] : trace === 'one' ? [{ name: 'started', time: String(one.began + 4_000_000n), attributes: {} }] : [])
const ns = (ms) => BigInt(Math.trunc(ms)) * 1_000_000n
const end = (one) => one.began + BigInt(one.took)
const counted = new Map(Object.values(TRACES).map((all) => [all, Map.groupBy(all, (one) => one.parent)]))
const row = (all, one) => ({ ...one, began: String(one.began), n: counted.get(all)?.get(one.id)?.length ?? null })
const inTime = ({ from, to }) => (one) => one.began <= ns(to) && end(one) >= ns(from)
const longest = (a, b) => b.took - a.took || (a.began < b.began ? -1 : 1)
const of = ({ trace }) => TRACES[trace] ?? []

export const answers = {
  traces_whole: ({ ids }) => ids.filter((id) => TRACES[id]).map((id) => {
    const all = TRACES[id]
    return { id, began: String(all[0].began), ended: String(all.map(end).reduce((a, b) => (a > b ? a : b))), spans: all.length, errors: all.filter((one) => one.message).length, name: all[0].name, service: all[0].service, other: all[0].service }
  }),
  trace_spans: (given) => of(given).slice(0, given.limit).map((one) => ({ ...one, began: String(one.began) })),
  trace_top: (given) => of(given).filter((one) => !one.parent).map((one) => row(of(given), one)),
  trace_level: (given) => of(given).filter((one) => one.parent === given.parent).filter(inTime(given)).sort(longest).slice(0, given.limit).map((one) => row(of(given), one)),
  trace_groups: (given) => [...Map.groupBy(of(given).filter((one) => one.parent === given.parent).filter(inTime(given)), (one) => one.name)].map(([name, all]) => ({
    name, service: all[0].service, n: all.length, total: all.reduce((sum, one) => sum + one.took, 0), most: Math.max(...all.map((one) => one.took)),
    began: String(all[0].began), ended: String(all.map(end).reduce((a, b) => (a > b ? a : b))), failed: all.filter((one) => one.message).length })),
  trace_named: (given) => of(given).filter((one) => given.ids.includes(one.id)).map((one) => row(of(given), one)),
  trace_failed: (given) => of(given).filter((one) => one.message).slice(0, given.limit).map((one) => row(of(given), one)),
  trace_events: (given) => of(given).filter((one) => given.ids.includes(one.id)).map((one) => ({ id: one.id, events: eventsOf(one, given.trace) })).filter((one) => one.events.length),
  trace_lines: (given) => (LOGS[given.trace] ?? []).filter((one) => given.ids.includes(one.span)).map(({ span, at, grade }) => ({ id: span, at, grade })),
  trace_covered: (given) => given.parents.map((id) => of(given).filter((one) => one.parent === id)).filter((all) => all.length).map((all) => ({ id: all[0].parent, began: String(all[0].began), ended: String(all.map(end).reduce((a, b) => (a > b ? a : b))) })),
  trace_services: (given) => [...Map.groupBy(of(given), (one) => one.service)].map(([service, all]) => ({ service, n: all.length })),
  trace_columns: () => [...new Set(Object.values(TRACES).flat().flatMap((one) => Object.keys(one.attributes)))].sort().map((name) => ({ name: `span_attributes.${name}` })),
  trace_search: (given) => {
    const columns = Object.entries(given).filter(([name]) => /^c\d+$/.test(name)).map(([, column]) => column.replace('span_attributes.', ''))
    const all = of(given).filter((one) => [one.name, one.id, one.message, ...columns.map((name) => one.attributes[name] ?? '')].join(' ').toLowerCase().includes(given.text.toLowerCase()))
    return all.slice(0, given.limit).map(({ id }) => ({ id, total: all.length }))
  },
  span: (given) => of(given).filter((one) => one.id === given.id).map((one) => ({
    span_id: one.id, trace_id: given.trace, service_name: one.service, span_kind: 'SPAN_KIND_INTERNAL', span_status_message: one.message, scope_name: 'shop', scope_version: '4.2',
    span_events: eventsOf(one, given.trace),
    span_links: one.id === 'pay' ? [{ trace_id: 'one', span_id: 's0', attributes: { why: 'the same customer' } }] : [],
    ...Object.fromEntries(Object.entries(one.attributes).map(([name, value]) => [`span_attributes.${name}`, value])), 'resource_attributes.host.name': 'shop-3', 'resource_attributes.service.version': '4.2.1' })),
  trace_logs: (given) => (LOGS[given.trace] ?? []).filter((one) => (!given.span || one.span === given.span) && (!given.to || (BigInt(one.at) >= ns(given.from) && BigInt(one.at) <= ns(given.to)))).slice(0, given.limit),
  log: (given) => Object.values(LOGS).flat().filter((one) => one.at === given.at).map((one) => ({ body: one.body, severity_text: one.level, severity_number: one.grade, trace_id: one.trace, span_id: one.span, scope_name: 'shop', log_attributes: { 'customer.kind': 'guest' }, resource_attributes: { 'host.name': 'shop-3' } })),
}
