import { expect, type Locator, type Page } from '@playwright/test'

export const holdResponse = async (page: Page, path: string): Promise<() => void> => {
  let release = (): void => {}
  const released = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(
    (url: URL) => url.pathname === path,
    async (route) => {
      await released
      await route.fallback()
    },
  )
  return release
}

export const animationNamesIn = (placeholder: Locator): Promise<readonly string[]> =>
  placeholder.evaluate((root) =>
    [root, ...root.querySelectorAll('*')]
      .map((element) => getComputedStyle(element).animationName)
      .filter((name) => name !== 'none'),
  )

/**
 * `reduce` comes first: an empty list would also pass with no placeholder
 * left, and the pulse found afterwards in the same area rules that out.
 */
export const expectPulseOnlyWithoutReducedMotion = async (
  page: Page,
  area: Locator,
): Promise<void> => {
  for (const { reducedMotion, expected } of [
    { reducedMotion: 'reduce', expected: [] },
    { reducedMotion: 'no-preference', expected: ['pulse'] },
  ] as const) {
    await page.emulateMedia({ reducedMotion })
    await expect(area, `still loading with ${reducedMotion}`).toBeVisible()
    const names = new Set(await animationNamesIn(area))
    expect([...names], `placeholder animations with ${reducedMotion}`).toEqual(expected)
  }
}

export type Box = {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export const settledBox = async (target: Locator): Promise<Box> =>
  await target.evaluate(async (element) => {
    await document.fonts.ready
    const read = (): Box => {
      const { x, y, width, height } = element.getBoundingClientRect()
      return { x, y, width, height }
    }
    const isSame = (a: Box, b: Box): boolean =>
      a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
    const isMoving = (): boolean =>
      document
        .getAnimations()
        .some(
          (animation) =>
            animation.playState === 'running' &&
            animation.effect?.getComputedTiming().endTime !== Infinity,
        )

    let last = read()
    for (let still = 0; still < 10;) {
      await new Promise((resolve) => requestAnimationFrame(resolve))
      const next = read()
      still = isSame(last, next) && !isMoving() ? still + 1 : 0
      last = next
    }
    return last
  })

export const expectSameBox = (after: Box, before: Box, what: string): void => {
  for (const edge of ['x', 'y', 'width', 'height'] as const) {
    expect(
      Math.abs(after[edge] - before[edge]),
      `${what} ${edge}: ${String(before[edge])} -> ${String(after[edge])}`,
    ).toBeLessThanOrEqual(1)
  }
}
