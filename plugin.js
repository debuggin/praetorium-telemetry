// What this plugin adds to Praetorium, by the names that plugin.toml gives it.
import { metric as metricDetails } from './metric.js'
import { live as board } from './board.js'
import { withTrace } from './lib/leads.js'
import { log } from './log.js'
import { live } from './page.js'
import { errors, metric, progress, services } from './widgets.js'

export { version } from './lib/version.js'
export const pages = { live: withTrace(live) }
export const boards = { live: withTrace(board, true) }
export const widgets = { metric, errors, progress, services }
export const details = { metric: metricDetails, log }
