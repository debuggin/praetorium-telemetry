/** Letters that share a place with a bar, as sentences; it runs in the browser. What is drawn counts: letters and bars are
    cut where what they stand in cuts them. */
export function overlap() {
  const cut = (element, { left, top, right, bottom }) => {
    for (let one = element; one; one = one.parentElement) {
      if (getComputedStyle(one).overflowX === 'visible') continue
      const box = one.getBoundingClientRect()
      ;[left, right, top, bottom] = [Math.max(left, box.left), Math.min(right, box.right), Math.max(top, box.top), Math.min(bottom, box.bottom)]
    }
    return right - left > 0.5 && bottom - top > 0.5 ? { left, right, top, bottom } : null
  }
  const letters = []
  const walk = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT)
  for (let node; (node = walk.nextNode()); ) {
    if (!node.data.trim() || !node.parentElement.checkVisibility({ visibilityProperty: true })) continue
    const range = document.createRange()
    range.selectNodeContents(node)
    for (const box of range.getClientRects()) {
      const at = cut(node.parentElement, box)
      if (at) letters.push({ ...at, says: node.data, in: node.parentElement })
    }
  }
  const wrong = []
  let n = 0
  for (const bar of document.querySelectorAll('.tel-span-bar, .tel-ring, .tel-point, .tel-share > i')) {
    const box = cut(bar.parentElement, bar.getBoundingClientRect())
    if (!box) continue
    n++
    for (const one of letters) if (!bar.contains(one.in) && one.left < box.right - 0.5 && box.left < one.right - 0.5 && one.top < box.bottom - 0.5 && box.top < one.bottom - 0.5) wrong.push(`a bar runs through “${one.says}”`)
  }
  // Nor do two letters of a row stand on each other, such as a time and what lies under a finger there.
  for (const row of document.querySelectorAll('.tel-row')) {
    const own = letters.filter((one) => row.contains(one.in))
    own.forEach((a, n) => own.slice(n + 1).forEach((b) => a.in !== b.in && a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 3 && b.top < a.bottom - 3 && wrong.push(`“${a.says}” stands on “${b.says}”`)))
  }
  return { n, wrong }
}
