// The board starts on Metrics and needs no keyboard.
import { live as page } from './page.js'

export const live = (element, praetorium) => page(element, praetorium, true)
