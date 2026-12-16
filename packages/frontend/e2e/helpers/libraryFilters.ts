import { expect, type Page } from '@playwright/test'

/** Above phone width the sort, decade and genre controls only exist while this is open. */
export const openFilterPopover = async (page: Page): Promise<void> => {
  await page.getByTestId('filter-summary').click()
  await expect(page.getByTestId('filter-popover')).toBeFocused()
}
