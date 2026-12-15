import type { Page } from '@playwright/test'

export interface FocusedElement {
  readonly label: string
  readonly isRepeat: boolean
  readonly isInListbox: boolean
  readonly outlineStyle: string
  readonly outlineWidth: string
  readonly outlineColor: string
  readonly boxShadow: string
  readonly isOutlineInside: boolean
  readonly clippedBy: readonly string[]
  readonly coveredBy: readonly string[]
}

const MAX_TAB_PRESSES = 250

const readFocusedElement = async (page: Page): Promise<FocusedElement | undefined> =>
  await page.evaluate(async () => {
    const CLIP_TOLERANCE_PX = 0.5
    const focused = document.activeElement
    if (!(focused instanceof HTMLElement) || focused === document.body) {
      return undefined
    }

    // Visually hidden radios hand the outline to their label.
    const labelElement =
      focused instanceof HTMLInputElement && focused.classList.contains('sr-only')
        ? focused.labels?.[0]
        : undefined
    const element = labelElement ?? focused

    await Promise.allSettled(
      element
        .getAnimations()
        .filter((animation) => animation instanceof CSSTransition)
        .map((transition) => transition.finished),
    )

    const describe = (target: Element): string => {
      const testid = target.getAttribute('data-testid')
      if (testid !== null) {
        return testid
      }
      const kind =
        target.getAttribute('role') ?? target.getAttribute('type') ?? target.tagName.toLowerCase()
      const owner = target.closest('[data-testid]')?.getAttribute('data-testid') ?? 'document'
      return `${owner} > ${kind}`
    }

    const isRepeat = focused.hasAttribute('data-focus-visited')
    focused.setAttribute('data-focus-visited', '')

    const style = getComputedStyle(element)
    const growth = Number.parseFloat(style.outlineOffset) + Number.parseFloat(style.outlineWidth)
    const box = element.getBoundingClientRect()
    const isOutlineInside = growth <= 0

    const clippedBy: string[] = []
    const report = (side: string, missing: number, by: string): void => {
      if (missing > CLIP_TOLERANCE_PX) {
        clippedBy.push(`${side} cut by ${missing.toFixed(1)}px at ${by}`)
      }
    }

    let { left, right, top, bottom } = {
      left: box.left - growth,
      right: box.right + growth,
      top: box.top - growth,
      bottom: box.bottom + growth,
    }
    let position = style.position

    for (
      let ancestor = element.parentElement;
      ancestor !== null;
      ancestor = ancestor.parentElement
    ) {
      const ancestorStyle = getComputedStyle(ancestor)
      const containsFixed =
        ancestorStyle.transform !== 'none' ||
        ancestorStyle.filter !== 'none' ||
        ancestorStyle.backdropFilter !== 'none'
      const isContainingBlock =
        containsFixed ||
        (position !== 'fixed' && (position !== 'absolute' || ancestorStyle.position !== 'static'))
      if (!isContainingBlock) {
        continue
      }
      position = ancestorStyle.position

      const name = describe(ancestor)
      const ancestorBox = ancestor.getBoundingClientRect()
      const portLeft = ancestorBox.left + ancestor.clientLeft
      const portTop = ancestorBox.top + ancestor.clientTop
      const portRight = portLeft + ancestor.clientWidth
      const portBottom = portTop + ancestor.clientHeight
      const isScroller = (overflow: string): boolean => overflow === 'auto' || overflow === 'scroll'

      if (isScroller(ancestorStyle.overflowX)) {
        const origin = portLeft - ancestor.scrollLeft
        report('left', origin - left, name)
        report('right', right - (origin + ancestor.scrollWidth), name)
        left = Math.max(left, portLeft)
        right = Math.min(right, portRight)
      } else if (ancestorStyle.overflowX !== 'visible') {
        report('left', portLeft - left, name)
        report('right', right - portRight, name)
      }

      if (isScroller(ancestorStyle.overflowY)) {
        const origin = portTop - ancestor.scrollTop
        report('top', origin - top, name)
        report('bottom', bottom - (origin + ancestor.scrollHeight), name)
        top = Math.max(top, portTop)
        bottom = Math.min(bottom, portBottom)
      } else if (ancestorStyle.overflowY !== 'visible') {
        report('top', portTop - top, name)
        report('bottom', bottom - portBottom, name)
      }
    }

    report('left', -left, 'viewport')
    report('top', -top, 'viewport')
    report('right', right - window.innerWidth, 'viewport')
    report('bottom', bottom - window.innerHeight, 'viewport')

    // Positioned descendants paint after their parent's outline, so one that
    // reaches into an inside outline hides it without changing any style.
    const outlineWidth = Number.parseFloat(style.outlineWidth)
    const coveredBy = isOutlineInside
      ? [...element.querySelectorAll('*')]
          .filter((descendant) => {
            const descendantBox = descendant.getBoundingClientRect()
            return (
              getComputedStyle(descendant).position !== 'static' &&
              descendantBox.width > 1 &&
              (descendantBox.left < box.left - growth + outlineWidth ||
                descendantBox.right > box.right + growth - outlineWidth ||
                descendantBox.top < box.top - growth + outlineWidth ||
                descendantBox.bottom > box.bottom + growth - outlineWidth)
            )
          })
          .map((descendant) => `painted over by ${describe(descendant)}`)
      : []

    return {
      label: describe(focused),
      isRepeat,
      isInListbox: focused.closest('[role="listbox"]') !== null,
      outlineStyle: style.outlineStyle,
      outlineWidth: style.outlineWidth,
      outlineColor: style.outlineColor,
      boxShadow: style.boxShadow,
      isOutlineInside,
      clippedBy,
      coveredBy,
    }
  })

// Headless UI's ListboxOptions swallows every Tab pressed inside it, so the
// track rows and everything after them are only reachable by script.
const focusNextTabbable = async (page: Page): Promise<void> => {
  await page.evaluate(() => {
    const tabbables = [
      ...document.querySelectorAll<HTMLElement>(
        'a[href], button, input, select, textarea, [tabindex]',
      ),
    ].filter(
      (element) =>
        element.tabIndex >= 0 &&
        !element.matches(':disabled') &&
        element.getClientRects().length > 0,
    )
    const current = tabbables.findIndex((element) => element === document.activeElement)
    tabbables[current + 1]?.focus()
  })
}

/**
 * Presses Tab until an already visited element is focused again. Focus passes
 * through <body> once when it wraps, so elements before the starting point
 * (a screen that focuses its own heading on entry) are covered too.
 */
export const walkFocusByTab = async (page: Page): Promise<readonly FocusedElement[]> => {
  const visited: FocusedElement[] = []
  let bodyPasses = 0

  for (let press = 0; press < MAX_TAB_PRESSES; press += 1) {
    await page.keyboard.press('Tab')
    let current = await readFocusedElement(page)

    if (current?.isRepeat === true && current.isInListbox) {
      await focusNextTabbable(page)
      current = await readFocusedElement(page)
    }
    if (current === undefined) {
      bodyPasses += 1
      if (bodyPasses > 2) {
        return visited
      }
      continue
    }
    if (current.isRepeat) {
      return visited
    }
    visited.push(current)
  }

  throw new Error(`Tab walk did not end after ${MAX_TAB_PRESSES} presses`)
}

export const readFocus = async (page: Page): Promise<FocusedElement> => {
  const focused = await readFocusedElement(page)
  if (focused === undefined) {
    throw new Error('Nothing is focused')
  }
  return focused
}
