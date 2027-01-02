// Run the plugin's queries for metrics in memory. Times are milliseconds.
// SQLite reads 1e999 as infinity where GreptimeDB also accepts 'inf'.
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { valuesOf } from '../lib/metrics.js'

export const from = 1_800_000
export const to = from + 3_600_000
export const first = from + 900_000
export const second = from + 1_800_000

function opened() {
  const db = new DatabaseSync(':memory:')
  db.function('date_bin', (ms, at) => Math.floor(at / ms) * ms)
  db.function('to_timestamp_millis', (at) => at)
  db.function('now', () => to)
  return db
}
function asked(db, query, values) {
  const sql = readFileSync(new URL('../plugin.toml', import.meta.url), 'utf8').split(`[queries.${query}]`)[1].split('"""')[1].replaceAll("INTERVAL '1 hour'", '3600000')
  const rows = db.prepare(sql.replaceAll(/{{(\w+)}}/g, (_, key) => {
    if (key === 'service') return `'${values.service}'`
    if (key === 'span' || key === 'step') return values[key] * 1000
    return values[key]
  })).all()
  db.close()
  return rows
}

/** The rows of a gauge that two programs sent without saying who they are, each with its own `view`. */
export function unnamed(metric, more) {
  const db = opened()
  db.exec(`CREATE TABLE ${metric.table} (greptime_timestamp INTEGER, view TEXT, greptime_value REAL)`)
  db.exec(`INSERT INTO ${metric.table} VALUES (${first}, 'map', 2), (${first}, 'list', 4), (${second}, 'map', 6)`)
  return asked(db, 'metric', valuesOf(metric, { from, to, step: 30, span: 3600, ...more }))
}

export function sent(delta, service = '', named = true) {
  const db = opened()
  db.exec('CREATE TABLE duration_bucket (greptime_timestamp INTEGER, service_name TEXT, instance TEXT, le TEXT, greptime_value REAL)')
  const add = db.prepare('INSERT INTO duration_bucket VALUES (?, ?, ?, ?, ?)')
  const sample = (time, instance, counts) => {
    let total = 0
    counts.forEach((n, i) => add.run(time, instance === 'c' ? 'shop.stock' : 'shop.web', instance, ['2', '10', '1e999'][i], total += n))
  }
  // Baselines preceding the window. The three instances share two service names.
  for (const id of ['a', 'b', 'c']) sample(from - 1000, id, [5, 2, 4])
  sample(first, 'a', delta ? [1, 3, 1] : [6, 5, 5])
  sample(first, 'b', delta ? [2, 1, 0] : [7, 3, 4])
  sample(first, 'c', delta ? [0, 1, 1] : [5, 3, 5])
  sample(second, 'a', delta ? [1, 1, 2] : [7, 6, 7])
  // In the same step a restarted. Only one individual range fell.
  sample(second + 5000, 'a', [3, 7, 8])
  sample(second + 30_000, 'a', delta ? [0, 0, 0] : [3, 7, 8])
  const metric = { table: 'duration_bucket', service: named ? 'service_name' : null, instance: 'instance', kind: 'histogram', delta }
  const values = valuesOf(metric, { service, from, to, step: 30, span: 3600 })
  return asked(db, 'histogram', values)
}
