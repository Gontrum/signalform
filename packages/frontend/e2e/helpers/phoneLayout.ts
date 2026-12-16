import { expect, type Page } from '@playwright/test'

// `document.documentElement` overflow is structurally always 0: the app root
// is overflow-hidden, so a row that hangs past its container scrolls an *inner*
// pane instead.
const DELIBERATE_HORIZONTAL_SCROLLERS = [
  'tag-chip-row',
  'sort-chip-row',
  'decade-chip-row',
  'genre-chips',
  'recently-added-list',
] as const

type HorizontalOverflow = {
  readonly testId: string
  readonly className: string
  readonly overflowPx: number
}

const findHorizontalOverflow = async (page: Page): Promise<readonly HorizontalOverflow[]> =>
  await page.evaluate(
    (allowedTestIds: readonly string[]) =>
      Array.from(document.querySelectorAll('*')).flatMap((element) => {
        const overflowPx = element.scrollWidth - element.clientWidth
        if (overflowPx <= 1) {
          return []
        }

        // Only elements that can actually scroll: a `truncate` label reports
        // the very same overflow while `overflow-x: hidden` pins it in place.
        const overflowX = getComputedStyle(element).overflowX
        if (overflowX !== 'auto' && overflowX !== 'scroll') {
          return []
        }

        const testId = element.getAttribute('data-testid') ?? ''
        if (allowedTestIds.includes(testId)) {
          return []
        }

        return [
          {
            testId: testId === '' ? '(no data-testid)' : testId,
            className: element.getAttribute('class') ?? '',
            overflowPx,
          },
        ]
      }),
    [...DELIBERATE_HORIZONTAL_SCROLLERS],
  )

export const expectNoInnerHorizontalOverflow = async (page: Page, where: string): Promise<void> => {
  const offenders = await findHorizontalOverflow(page)

  expect(
    offenders,
    `${where}: unintended horizontal scrolling in ${offenders
      .map(
        (offender) =>
          `${offender.testId} (+${String(offender.overflowPx)}px, class="${offender.className}")`,
      )
      .join(' | ')}`,
  ).toEqual([])
}

// A pane that hangs below the fold inside an overflow-hidden ancestor is
// unreachable: a clipped box has no scrollbar and no touch scrolling.
type VerticalReach = {
  readonly top: number
  readonly bottom: number
  readonly viewportHeight: number
  readonly scrollerTestId: string
  readonly scrollerScrollHeight: number
  readonly scrollerClientHeight: number
  readonly unreachableAbovePx: number
  readonly unreachableBelowPx: number
}

const measureVerticalReach = async (page: Page, selector: string): Promise<VerticalReach> =>
  await page.evaluate((targetSelector: string) => {
    const target = document.querySelector(targetSelector)
    if (!target) {
      throw new Error(`nothing matches ${targetSelector}`)
    }

    // A clipped ancestor is still programmatically scrollable, and Playwright's
    // own scroll-into-view before a click leaves it that way. Rewinding every
    // one of them — the whole chain up to the document root, not just those
    // below the nearest scroller — restores the only vertical position a user
    // can actually produce.
    const scroller = ((): Element | undefined => {
      let nearestScroller: Element | undefined

      for (let node = target.parentElement; node !== null; node = node.parentElement) {
        const overflowY = getComputedStyle(node).overflowY
        if (overflowY === 'auto' || overflowY === 'scroll') {
          nearestScroller ??= node
          continue
        }
        node.scrollTop = 0
      }

      return nearestScroller
    })()

    const rect = target.getBoundingClientRect()
    const viewportHeight = window.innerHeight

    if (!scroller) {
      return {
        top: Math.round(rect.top),
        bottom: Math.round(rect.bottom),
        viewportHeight,
        scrollerTestId: '(nothing scrolls)',
        scrollerScrollHeight: 0,
        scrollerClientHeight: 0,
        unreachableAbovePx: Math.max(0, Math.round(0 - rect.top)),
        unreachableBelowPx: Math.max(0, Math.round(rect.bottom - viewportHeight)),
      }
    }

    const scrollerRect = scroller.getBoundingClientRect()
    const remainingScroll = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop
    const visibleTop = Math.max(0, scrollerRect.top)
    const visibleBottom = Math.min(viewportHeight, scrollerRect.bottom)

    return {
      top: Math.round(rect.top),
      bottom: Math.round(rect.bottom),
      viewportHeight,
      scrollerTestId: scroller.getAttribute('data-testid') ?? '(no data-testid)',
      scrollerScrollHeight: scroller.scrollHeight,
      scrollerClientHeight: scroller.clientHeight,
      // Both edges measured against the scroll extent the user can reach:
      // rewinding to the start lifts the top edge by scrollTop, running to
      // the end lifts the bottom edge by whatever scrolling is left.
      unreachableAbovePx: Math.max(0, Math.round(visibleTop - (rect.top + scroller.scrollTop))),
      unreachableBelowPx: Math.max(0, Math.round(rect.bottom - remainingScroll - visibleBottom)),
    }
  }, selector)

export const expectVerticallyReachable = async (
  page: Page,
  selector: string,
  where: string,
): Promise<void> => {
  const reach = await measureVerticalReach(page, selector)

  const detail =
    `${where}: ${selector} spans ${String(reach.top)}..${String(reach.bottom)}px in a ` +
    `${String(reach.viewportHeight)}px viewport, nearest scroller "${reach.scrollerTestId}" ` +
    `(scrollHeight ${String(reach.scrollerScrollHeight)}, clientHeight ` +
    `${String(reach.scrollerClientHeight)})`

  expect(reach.unreachableBelowPx, `${detail} — cut off below the fold`).toBeLessThanOrEqual(1)
  expect(reach.unreachableAbovePx, `${detail} — cut off above the fold`).toBeLessThanOrEqual(1)
}

// Declared scrollers, not overflowing ones: an `overflow-y: auto` box that
// happens to fit today is still the second scroller the moment one more row
// arrives, and that is the state rule 2 of docs/mobile-pwa.md forbids.
export const findVerticalScrollers = async (page: Page): Promise<readonly string[]> =>
  await page.evaluate(() =>
    Array.from(document.querySelectorAll('*')).flatMap((element) => {
      const overflowY = getComputedStyle(element).overflowY
      if (overflowY !== 'auto' && overflowY !== 'scroll') {
        return []
      }
      if (element.clientHeight === 0) {
        return []
      }
      return [element.getAttribute('data-testid') ?? `(no data-testid) ${element.className}`]
    }),
  )
