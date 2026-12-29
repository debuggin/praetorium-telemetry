// The little that the pages need to draw: elements, lists that keep theirs, and lists that keep still.

/** An element: `h('p.quiet', { onclick }, 'text', other)`. A property that is false or missing is left out. */
export function h(is, given = {}, ...children) {
  if (given instanceof Node || Array.isArray(given) || typeof given !== 'object' || given === null) children.unshift(given), (given = {})
  const [tag, ...classes] = is.split('.')
  const element = document.createElement(tag || 'div')
  if (classes.length) element.className = classes.join(' ')
  for (const [name, value] of Object.entries(given)) {
    if (name.startsWith('on')) element.addEventListener(name.slice(2), value)
    else if (name === 'value') element.value = value
    else if (value !== false && value !== null && value !== undefined) element.setAttribute(name, value === true ? '' : value)
  }
  element.append(...children.flat(Infinity).filter((one) => one !== null && one !== undefined && one !== false))
  return element
}
/** What all of one place stands in. Used by finger it gives all that can be hit the room for that. */
export const root = (classes, touch) => h('div', { class: `tel ${classes}${touch ? ' tel-touch' : ''}` })
/** The same in SVG. */
export function s(tag, given = {}, ...children) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [name, value] of Object.entries(given)) if (value !== null && value !== undefined) element.setAttribute(name, value)
  element.append(...children.filter((one) => one !== null && one !== undefined))
  return element
}
export const put = (element, ...children) => element.replaceChildren(...children.flat(Infinity).filter((one) => one !== null && one !== undefined && one !== false))
export function say(element, text) {
  if (element.textContent !== text) element.textContent = text
}

/** Puts things into a box, each in an element of its own that it keeps as long as it looks the same: so what one is
    pointing at, reading or marking is not taken away by news. */
export function fill(box, all, key, draw, looks = JSON.stringify) {
  const old = box.is ?? new Map()
  const now = new Map()
  let at = box.firstChild
  for (const one of all) {
    const id = key(one)
    if (now.has(id)) continue
    const look = looks(one)
    const was = old.get(id)
    const element = was?.look === look ? was.element : draw(one)
    if (was && was.element !== element) {
      if (at === was.element) at = at.nextSibling
      was.element.replaceWith(element)
    }
    now.set(id, { look, element })
    if (element === at) at = at.nextSibling
    else box.insertBefore(element, at)
  }
  for (const [id, { element }] of old) if (!now.has(id)) element.remove()
  while (at) {
    const next = at.nextSibling
    at.remove()
    at = next
  }
  box.is = now
}

/** A list that news does not move under the hand: while the pointer or the keyboard is in it, or it is scrolled, its order
    stands and only what its rows say changes. How many are new is said above it, and a click brings them in. */
export function steady(scroll, { key, draw, looks, none }) {
  const box = h('div')
  const news = h('button.pill.tight.tel-news', { type: 'button', hidden: true, onclick: () => take() })
  scroll.append(h('div.tel-over', { role: 'status' }, news), box)
  let now = []
  let held = null
  let near = false
  const inHand = () => near || scroll.scrollTop > 0 || !!box.querySelector(':focus-visible')
  function show() {
    let all = now
    if (held) {
      const is = new Map(now.map((one) => [key(one), one]))
      const known = new Set(held.map(key))
      all = held = held.map((one) => is.get(key(one)) ?? one)
      const n = now.reduce((sum, one) => sum + Number(!known.has(key(one))), 0)
      news.hidden = !n
      say(news, `${n} new`)
    } else news.hidden = true
    if (all.length || !none) fill(box, all, key, draw, looks)
    else (box.is = undefined), put(box, none())
  }
  function look() {
    const hand = inHand()
    if (hand && !held && now.length) held = now
    else if (!hand && held) (held = null), show()
  }
  function take() {
    held = null
    scroll.scrollTop = 0
    show()
    if (inHand()) held = now
  }
  scroll.addEventListener('pointerenter', (event) => event.pointerType === 'mouse' && ((near = true), look()))
  scroll.addEventListener('pointerleave', () => ((near = false), look()))
  scroll.addEventListener('focusin', look)
  scroll.addEventListener('focusout', () => setTimeout(look))
  scroll.addEventListener('scroll', look, { passive: true })
  return {
    /** `fresh` when the user asked for something else: that counts at once. */
    set(all, fresh = false) {
      now = all
      if (fresh) held = inHand() ? now : null
      show()
    },
  }
}

/** What stands where there is nothing to show, and why. */
export function nothing(says, failed = false) {
  return h('div.tel-nothing', { role: failed ? 'alert' : 'status' },
    s('svg', { width: 112, height: 30, viewBox: '0 0 112 30', fill: 'none', 'aria-hidden': 'true' },
      s('circle', { cx: 8, cy: 15, r: 4, fill: 'var(--ash)' }),
      s('path', { d: failed ? 'M14 15h32M66 15h32' : 'M14 15h82', stroke: 'var(--line-strong)', 'stroke-width': 1.5, 'stroke-dasharray': failed ? null : '5 5' }),
      failed ? s('path', { d: 'M52 11l8 8m0-8-8 8', stroke: 'var(--red)', 'stroke-width': 1.7, 'stroke-linecap': 'round' }) : null,
      s('circle', { cx: 104, cy: 15, r: 4.5, stroke: 'var(--line-strong)', 'stroke-width': 1.5 })),
    h('p', says))
}
/** The shape and colour of a state: live, failed, warned, waiting, or past. */
export function glyph(state) {
  const svg = s('svg', { class: 'tel-glyph', width: 12, height: 12, viewBox: '0 0 12 12', fill: 'none', 'aria-hidden': 'true' })
  const draw = {
    live: [s('circle', { cx: 6, cy: 6, r: 5.5, fill: 'var(--ember)', opacity: 0.24 }), s('circle', { cx: 6, cy: 6, r: 3, fill: 'var(--ember)' })],
    failed: [s('path', { d: 'M2.5 2.5l7 7m0-7-7 7', stroke: 'var(--red)', 'stroke-width': 1.7, 'stroke-linecap': 'round' })],
    warned: [s('circle', { cx: 6, cy: 6, r: 3, fill: 'var(--warm)' })],
    waits: [s('circle', { cx: 6, cy: 6, r: 3.5, stroke: 'var(--steel)', 'stroke-width': 1.5, 'stroke-dasharray': '2.5 2' })],
    past: [s('circle', { cx: 6, cy: 6, r: 2.5, fill: 'var(--ash)' })],
  }[state]
  svg.append(...draw)
  return svg
}
/** A row of buttons of which one is chosen. */
export function choice(name, all, is, choose) {
  return h('div.choices', { role: 'group', 'aria-label': name }, all.map(([value, says]) =>
    h('button.pill.tight', { type: 'button', 'aria-pressed': String(value === is), onclick: () => choose(value) }, h('span', says))))
}
/** Puts a text on the clipboard. A browser gives a page the clipboard only from this machine or over https; elsewhere the
    page copies as one does by hand. */
export async function copy(text) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const field = h('textarea', { readonly: true, style: 'position:fixed;top:0;opacity:0' }, text)
    document.body.append(field)
    field.select()
    const done = document.execCommand('copy')
    field.remove()
    if (!done) throw new Error('The browser did not let it be copied')
  }
}
