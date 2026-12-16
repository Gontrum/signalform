import type { Locator, Page } from '@playwright/test'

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
