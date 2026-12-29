// What this plugin adds to Praetorium, by the names that plugin.toml gives it.
import { metric as metricDetails } from './metric.js'
import { live as board } from './board.js'
import { live } from './page.js'
import { log, trace } from './trace.js'
import { errors, metric, progress, services } from './widgets.js'

export const pages = { live }
export const boards = { live: board }
export const widgets = { metric, errors, progress, services }
export const details = { trace, metric: metricDetails, log }
