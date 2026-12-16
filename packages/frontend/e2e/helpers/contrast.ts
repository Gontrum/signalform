import { test, expect, type Locator, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { localTrack } from './fixtures.ts'

export interface SchemeColours {
  readonly surfaceHover: string
  readonly text: string
  readonly textMuted: string
  readonly textFaint: string
  readonly error: string
  readonly errorTint: string
  readonly errorTintHover: string
  readonly accentStrong: string
  readonly accentTint: string
  readonly accentTintStrong: string
  readonly radioTint: string
  readonly accentInsetRing: RegExp
}

const schemeColours = {
  light: {
    surfaceHover: 'rgb(250, 250, 250)',
    text: 'rgb(23, 23, 23)',
    textMuted: 'rgb(82, 82, 82)',
    textFaint: 'rgb(115, 115, 115)',
    error: 'rgb(239, 68, 68)',
    errorTint: 'oklab(0.636841 0.187884 0.0889429 / 0.1)',
    errorTintHover: 'oklab(0.636841 0.187884 0.0889429 / 0.15)',
    accentStrong: 'rgb(29, 78, 216)',
    accentTint: 'rgb(239, 246, 255)',
    accentTintStrong: 'rgb(219, 234, 254)',
    radioTint: 'oklab(0.93191 -0.00782195 -0.0305777 / 0.6)',
    accentInsetRing: /rgb\(37, 99, 235\) 0px 0px 0px 2px inset/,
  },
  dark: {
    surfaceHover: 'rgb(38, 38, 38)',
    text: 'rgb(245, 245, 245)',
    textMuted: 'rgb(179, 179, 179)',
    textFaint: 'rgb(163, 163, 163)',
    error: 'rgb(239, 68, 68)',
    errorTint: 'oklab(0.636841 0.187884 0.0889429 / 0.1)',
    errorTintHover: 'oklab(0.636841 0.187884 0.0889429 / 0.15)',
    accentStrong: 'rgb(147, 197, 253)',
    accentTint: 'rgb(30, 42, 68)',
    accentTintStrong: 'rgb(42, 59, 96)',
    radioTint: 'oklab(0.35645 -0.00655377 -0.0680091 / 0.6)',
    accentInsetRing: /rgb\(96, 165, 250\) 0px 0px 0px 2px inset/,
  },
} as const satisfies Record<'light' | 'dark', SchemeColours>

export const describeInBothSchemes = (
  title: string,
  defineTests: (colours: SchemeColours) => void,
): void => {
  for (const colorScheme of ['light', 'dark'] as const) {
    test.describe(`${title} (${colorScheme})`, () => {
      test.use({ colorScheme })
      defineTests(schemeColours[colorScheme])
    })
  }
}

export const playingStatus = {
  status: 'playing',
  currentTime: 65,
  trackDuration: 240,
  volume: 70,
  currentTrack: { ...localTrack, duration: 240 },
  queuePreview: [],
}

export const failRequest = async (page: Page, path: string): Promise<void> => {
  await page.route(
    (url: URL) => url.pathname === path,
    (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ code: 'LMS_UNREACHABLE', message: 'unreachable' }),
      }),
  )
}

export const dropRequest = async (page: Page, path: string): Promise<void> => {
  await page.route(
    (url: URL) => url.pathname === path,
    (route) => route.abort(),
  )
}

const finishAnimations = (page: Page): Promise<void> =>
  page.evaluate(async () => {
    const finite = document
      .getAnimations()
      .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity)
    await Promise.allSettled(finite.map((animation) => animation.finished))
  })

export const settle = async (page: Page): Promise<void> => {
  await page.mouse.move(0, 0)
  await finishAnimations(page)
}

// `measuredTexts` guards against a vacuous pass: axe files text it cannot
// resolve a background for under "incomplete", not under "violations".
export const expectSufficientContrast = async (
  page: Page,
  measuredTexts: readonly string[],
  hovered?: Locator,
): Promise<void> => {
  await settle(page)
  if (hovered !== undefined) {
    await hovered.hover()
    await finishAnimations(page)
  }
  const results = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze()

  const violations = results.violations.flatMap((violation) =>
    violation.nodes.map((node) => `${node.html} -> ${node.any.map((c) => c.message).join(' ')}`),
  )
  expect(violations).toEqual([])

  const measured = results.passes.flatMap((pass) => pass.nodes.map((node) => node.html)).join('\n')
  const unresolved = results.incomplete
    .flatMap((check) => check.nodes.map((node) => node.html))
    .join('\n')
  for (const text of measuredTexts) {
    expect(measured).toContain(text)
    expect(unresolved).not.toContain(text)
  }
}
