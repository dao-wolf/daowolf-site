// Checks that run inside the page (page.evaluate), so each function is self-contained. They look through open
// shadow roots, where the embedded tools render.

/**
 * Resolves once the page looks as it will stay: every custom element defined (its script loaded and run),
 * fonts loaded, and every animation that ends has ended (the site's background particles loop for ever).
 * Measuring sooner gives false results, above all on a deployed site, where scripts arrive later.
 */
export async function settled() {
  const pending = new Set(
    [...document.querySelectorAll(":not(:defined)")].map(el => el.localName)
  )
  await Promise.all([...pending].map(tag => customElements.whenDefined(tag)))
  await document.fonts.ready
  const ending = document
    .getAnimations()
    .filter(a => a.effect?.getComputedTiming().iterations !== Infinity)
  await Promise.all(ending.map(a => a.finished.catch(() => undefined)))
}

/**
 * Visible elements that reach past the right edge of the screen, outermost only, with how far. The site clips
 * its wrapper sideways (global.css, overflow-x: clip), so the page itself never scrolls sideways: anything
 * wider is cut off instead. Rows that scroll sideways on purpose (overflow-x: auto or scroll) are left out.
 */
export function pastRightEdge(): string[] {
  const edge = document.documentElement.clientWidth
  const parentOf = (el: Element): Element | null =>
    el.parentElement ?? (el.parentNode as ShadowRoot | null)?.host ?? null
  const inScrollingRow = (el: Element) => {
    for (let at = parentOf(el); at; at = parentOf(at)) {
      if (/auto|scroll/.test(getComputedStyle(at).overflowX)) return true
    }
    return false
  }
  const crossesEdge = (el: Element) => {
    const box = el.getBoundingClientRect()
    if (box.width === 0 || getComputedStyle(el).visibility === "hidden")
      return false
    return box.right > edge + 1
  }
  const found = new Set<Element>()
  const walk = (root: Document | ShadowRoot) => {
    for (const el of root.querySelectorAll("*")) {
      if (crossesEdge(el) && !inScrollingRow(el)) found.add(el)
      if (el.shadowRoot) walk(el.shadowRoot)
    }
  }
  walk(document)
  const name = (el: Element) =>
    [el.localName, ...el.classList].join(".") + (el.id ? `#${el.id}` : "")
  return [...found]
    .filter(el => !found.has(parentOf(el) as Element))
    .map(el => {
      const over = Math.round(el.getBoundingClientRect().right - edge)
      return `${name(el)} reaches ${over}px past the right edge`
    })
}

export interface Box {
  name: string
  top: number
  right: number
  bottom: number
  left: number
}

/** Sticky elements currently stuck at their `top` offset and on screen, with their boxes. */
export function stuckElements(): Box[] {
  const stuck: Box[] = []
  const isStuck = (el: Element) => {
    const style = getComputedStyle(el)
    if (style.position !== "sticky") return false
    const box = el.getBoundingClientRect()
    return box.height > 0 && Math.abs(box.top - parseFloat(style.top)) <= 1
  }
  const walk = (root: Document | ShadowRoot) => {
    for (const el of root.querySelectorAll("*")) {
      if (isStuck(el)) {
        const { top, right, bottom, left } = el.getBoundingClientRect()
        const name = [el.localName, ...el.classList].join(".")
        stuck.push({ name, top, right, bottom, left })
      }
      if (el.shadowRoot) walk(el.shadowRoot)
    }
  }
  walk(document)
  return stuck
}

export function overlaps(a: Omit<Box, "name">, b: Omit<Box, "name">) {
  const across = a.left < b.right && b.left < a.right
  const down = a.top < b.bottom && b.top < a.bottom
  return across && down
}

/** The styles that can show keyboard focus, on the element that has it (inside shadow roots too). */
export function focusStyles(el: Element) {
  const style = getComputedStyle(el)
  const outline =
    style.outlineStyle === "none" || parseFloat(style.outlineWidth) === 0
      ? "none"
      : `${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}`
  return {
    outline,
    boxShadow: style.boxShadow,
    border: style.borderColor,
    background: style.backgroundColor,
    color: style.color,
    textDecoration: style.textDecorationLine,
  }
}

/** The element with focus, looking inside shadow roots. */
export function deepActiveElement(): Element | null {
  let active = document.activeElement
  while (active?.shadowRoot?.activeElement)
    active = active.shadowRoot.activeElement
  return active
}
