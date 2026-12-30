/** Words that the edge of the window or of a row that scrolls sideways cuts; it runs in the browser. */
export const cutAtTheSide = () => {
  const wrong = []
  const walk = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT)
  for (let node; (node = walk.nextNode()); ) {
    if (!node.data.trim() || !node.parentElement.checkVisibility({ visibilityProperty: true })) continue
    const range = document.createRange()
    range.selectNodeContents(node)
    let { left, right } = range.getBoundingClientRect()
    // A phone makes its window wider when something doesn't fit, but not its screen.
    let [from, to] = [0, screen.width]
    for (let one = node.parentElement; one; one = one.parentElement) {
      const style = getComputedStyle(one)
      // A range includes text hidden behind an ellipsis. Its box must still fit.
      if (style.overflowX === 'hidden' && style.textOverflow === 'ellipsis') {
        ;({ left, right } = one.getBoundingClientRect())
      } else if (style.overflowX === 'auto') {
        const box = one.getBoundingClientRect()
        ;[from, to] = [Math.max(from, box.left), Math.min(to, box.right)]
      }
    }
    if (left < from - 0.5 || right > to + 0.5) wrong.push(node.data)
  }
  return wrong
}
