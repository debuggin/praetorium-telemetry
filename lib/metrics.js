// What the store knows of its metrics, and how the values of one become lines.
import { measured } from './words.js'

const said = (options, name) => new RegExp(`(?:^| )greptime\\.semantic\\.metric\\.${name}=(\\S+)`).exec(options ?? '')?.[1]
/** Labels that say who sends and not what is measured. */
const SENDER = /^(job|instance|service_.*|host_.*|os_.*|process_.*|telemetry_sdk_.*|otel_scope_.*|otlp_.*|le|__.*)$/

/** All metrics of the store, by the names their programs gave them. The tables of a histogram are one metric. */
export function metricsOf(tables, columns) {
  const labels = new Map()
  for (const { table_name, column_name } of columns) {
    if (!labels.has(table_name)) labels.set(table_name, [])
    labels.get(table_name).push(column_name)
  }
  const names = new Set(tables.map((one) => one.table_name))
  // OpenTelemetry can omit the sum, for example when measurements can be negative.
  const histograms = new Set(tables.filter(({ table_name, create_options }) =>
    table_name.endsWith('_bucket') && said(create_options, 'type') === 'histogram').map(({ table_name }) => table_name.slice(0, -7)))
  const all = []
  for (const { table_name: table, table_id: id, create_options: options } of tables) {
    const has = labels.get(table) ?? []
    if (!has.includes('greptime_value') || /(^| )physical_metric_table=/.test(options ?? '')) continue
    const family = /^(.+)_(bucket|sum|count)$/.exec(table)
    const inFamily = family && (histograms.has(family[1]) || ['bucket', 'sum', 'count'].every((part) => names.has(`${family[1]}_${part}`)))
    if (inFamily && family[2] !== 'bucket') continue
    const type = said(options, 'type') ?? (/_total$/.test(table) ? 'counter' : 'gauge')
    // What goes up and down is drawn as it is, whatever it is called.
    const kind = inFamily ? 'histogram' : type === 'counter' ? 'counter' : 'gauge'
    all.push({
      table, id, kind,
      name: said(options, 'original_name') ?? (inFamily ? family[1] : table),
      unit: said(options, 'unit') ?? unitOf(inFamily ? family[1] : table),
      delta: said(options, 'temporality') === 'delta',
      service: has.includes('service_name') ? 'service_name' : has.includes('job') ? 'job' : null,
      instance: ['service_instance_id', 'instance'].find((name) => has.includes(name)) ?? null,
      labels: has.filter((name) => name !== 'greptime_value' && !SENDER.test(name)),
    })
  }
  return all.sort((a, b) => (a.name < b.name ? -1 : 1))
}
/** A store that isn't told the unit has it in the name, as Prometheus does. */
function unitOf(table) {
  const name = table.replace(/_total$/, '')
  if (/_bytes$/.test(name)) return 'By'
  if (/_seconds$/.test(name)) return 's'
  if (/_milliseconds$/.test(name)) return 'ms'
  if (/_percent$/.test(name)) return '%'
  return ''
}
/** The one table under all metrics, if the store has it. */
export const physicalOf = (tables) => tables.map((one) => /(?:^| )on_physical_table=(\S+)/.exec(one.create_options ?? '')?.[1]).find(Boolean) ?? null
export const find = (all, name) => all.find((one) => one.table === name || one.name === name)

/** Metrics in groups by the first two parts of their names, as `process.cpu`; one that is alone there goes by the first. */
export function groupsOf(metrics) {
  const begins = ({ name }, n) => {
    const by = name.includes('.') ? '.' : '_'
    const parts = name.split(by)
    return parts.slice(0, Math.max(1, Math.min(n, parts.length - 1))).join(by)
  }
  const near = Map.groupBy(metrics, (one) => begins(one, 2))
  const all = Map.groupBy(metrics, (one) => begins(one, near.get(begins(one, 2)).length > 1 ? 2 : 1))
  return [...all].map(([name, metrics]) => ({ name, metrics })).sort((a, b) => (a.name < b.name ? -1 : 1))
}

/** The values of the query `metric`, for a metric cut by a label. */
export function valuesOf(metric, { service = '', label = '', span, from = 0, to = 0, step, limit = 20_000 }) {
  const histogram = metric.kind === 'histogram'
  const any = metric.service ?? (histogram ? '__unnamed' : 'greptime_timestamp')
  return {
    metric: metric.table,
    service_column: any,
    ...(histogram ? { delta: Number(metric.delta) } : { label: label && metric.labels.includes(label) ? label : any }),
    instance: metric.instance ?? any,
    service: metric.service ? service : '',
    span, from, to, step, limit,
  }
}

const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 14_400, 21_600, 43_200, 86_400]
/** How many seconds one of about `n` steps is over so many. */
export const stepFor = (seconds, n = 120) => STEPS.find((step) => seconds / step <= n) ?? Math.ceil(seconds / n / 86_400) * 86_400

// The store has already added like ranges across services. Never infer a lower
// bound from a neighbour that might belong to a different sender.
export function histogramOf(rows) {
  const ranges = new Map()
  const steps = new Map()
  let peak = 0
  for (const { at, lower_bound, le, n } of rows) {
    if (at === null) continue // A service name for the picker.
    const low = lower_bound == null ? -Infinity : Number(lower_bound)
    const high = /^\+?inf/i.test(le) ? Infinity : Number(le)
    const key = `${low}:${high}`
    if (!ranges.has(key)) ranges.set(key, { key, low, high })
    if (n === null) continue
    if (!steps.has(at)) steps.set(at, { total: 0, cells: new Map() })
    const step = steps.get(at)
    step.total += n
    step.cells.set(key, n)
    peak = Math.max(peak, n)
  }
  return { ranges: [...ranges.values()].sort((a, b) => b.high - a.high || b.low - a.low), steps, peak }
}

/**
 * The lines of a metric from the rows of its query: `[{ name, last, points: [[at, value]] }]`, times in milliseconds. A point
 * stands where its step begins; `last` is when the line was heard last, which may be most of a step later.
 * A gauge is its mean in each step. A counter only grows, so what counts is how much in a second; one that starts again
 * at 0 has grown by what it shows.
 */
export function linesOf(metric, rows, step) {
  const key = (row) => JSON.stringify([row.service, row.label, row.instance])
  const each = new Map()
  for (const row of rows.toSorted((a, b) => a.at - b.at)) {
    if (!each.has(key(row))) each.set(key(row), [])
    each.get(key(row)).push(row)
  }
  const name = (row) => (row.label === row.service ? String(row.service) : `${row.service} ${row.label}`)
  /** For each step how much was added, and in what time: from one last value to the next, since the step that is now is
      not over yet. Until half of it is, it says too little and is left out. */
  const grown = (all) => all.flatMap((row, n) => {
    const before = all[n - 1]
    const ms = before ? Math.max(1, row.last - before.last) : step * 1000
    if (n && n === all.length - 1 && ms < step * 500) return []
    if (metric.delta) return [[row.at, row.total, ms]]
    return before ? [[row.at, row.most >= before.most ? row.most - before.most : row.most, ms]] : []
  })
  const lines = new Map()
  const heard = new Map()
  for (const row of rows) heard.set(name(row), Math.max(heard.get(name(row)) ?? 0, row.last))
  const into = (line, at, value) => {
    if (!lines.has(line)) lines.set(line, new Map())
    const points = lines.get(line)
    points.set(at, [...(points.get(at) ?? []), value])
  }
  if (metric.kind === 'counter') {
    for (const all of each.values()) for (const [at, n, ms] of grown(all)) into(name(all[0]), at, (n * 1000) / ms)
  } else for (const all of each.values()) for (const row of all) if (row.mean !== null) into(name(row), row.at, row.mean)
  // Several instances of one service are one line: what they do adds up, what they are is their mean.
  const sum = (values) => values.reduce((a, b) => a + b, 0)
  return [...lines].map(([name, points]) => ({
    name,
    last: heard.get(name),
    points: [...points].map(([at, values]) => [at, metric.kind === 'counter' ? sum(values) : sum(values) / values.length]).sort((a, b) => a[0] - b[0]),
  })).sort((a, b) => (a.name < b.name ? -1 : 1))
}
export const unitOfLines = (metric) => (metric.kind === 'counter' ? `${metric.unit === '1' ? '' : metric.unit}/s` : metric.unit)
export const valueOf = (metric, value) => measured(value, unitOfLines(metric), `${metric.table} ${metric.name}`)

/**
 * How far a run is, from the steps of what is done and of how much there is: the last run in them. One begins where the
 * count falls or where nothing was told for long.
 */
export function runOf(done, all, now, { step, silent = 60_000 } = {}) {
  const points = done.toSorted((a, b) => a.at - b.at)
  if (!points.length) return null
  let first = points.length - 1
  while (first > 0 && points[first - 1].most <= points[first].most && points[first].at - points[first - 1].at <= Math.max(600_000, 3 * step * 1000)) first--
  const run = points.slice(first)
  const [began, end] = [run[0].first, run.at(-1)]
  const of = typeof all === 'number' ? all : (all.filter((one) => one.last >= began).sort((a, b) => a.at - b.at).at(-1)?.most ?? null)
  // The last ten minutes say how fast it goes now; a shorter run is taken whole.
  const from = run.find((one) => one.last >= end.last - 600_000) ?? run[0]
  const speed = end.last > from.last ? (end.most - from.most) / (end.last - from.last) : 0
  const live = now - end.last < Math.max(silent, 2 * step * 1000)
  const part = of ? Math.min(1, end.most / of) : null
  // A program may go on telling its count when nothing is added to it any more.
  const moved = run.find((one) => one.most === end.most).last
  return {
    done: end.most, of, part, began, moved, last: end.last,
    state: part === 1 ? 'done' : live ? 'live' : 'ended',
    speed: speed * 1000,
    left: live && of && speed && part < 1 ? (of - end.most) / speed : null,
  }
}
