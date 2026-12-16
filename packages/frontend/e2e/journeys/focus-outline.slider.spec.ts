import { test, expect, type Page } from '@playwright/test'
import { listenBrainzConfig } from '../helpers/fixtures.ts'
import { readFocus } from '../helpers/focusWalk.ts'
import { setupApiMocks } from '../helpers/mockApi.ts'

const ACCENT_600 = 'rgb(37, 99, 235)'
const MIN_DISTANCE_PX = { label: 1, leftCaption: 4, rightCaption: 4, nextRow: 4 } as const
const MIN_TOUCH_HEIGHT_PX = 44

const VIEWPORTS = [
  { width: 375, height: 812 },
  { width: 1280, height: 800 },
] as const

const LANGUAGES = [
  { language: 'en', texts: ['Comfort ↔ Discovery', 'Only familiar', 'Only new'] },
  { language: 'de', texts: ['Komfort ↔ Entdeckung', 'Nur Bekanntes', 'Nur Neues'] },
] as const

interface SliderFocusGeometry {
  readonly texts: readonly string[]
  readonly outlinedElements: number
  readonly inputHeight: number
  readonly frameCoversInputWidth: boolean
  readonly centreOffset: number
  readonly distances: {
    readonly label: number
    readonly leftCaption: number
    readonly rightCaption: number
    readonly nextRow: number
  }
}

const focusSliderByKeyboard = async (page: Page): Promise<void> => {
  await page.getByTestId('personal-radio-toggle').focus()
  await page.keyboard.press('Tab')
  await expect(page.getByTestId('discovery-slider')).toBeFocused()
}

const readSliderFocusGeometry = async (page: Page): Promise<SliderFocusGeometry> =>
  await page.getByTestId('discovery-slider-section').evaluate((section) => {
    const input = section.querySelector('input')
    const label = section.querySelector('label')
    const [leftCaption, rightCaption] = section.querySelectorAll('span')
    const nextRow = section.nextElementSibling
    const outlined = [...section.querySelectorAll('*')].filter(
      (element) => getComputedStyle(element).outlineStyle !== 'none',
    )
    const [framed] = outlined
    if (!input || !label || !leftCaption || !rightCaption || !nextRow || !framed) {
      throw new Error('Slider section is incomplete or shows no outline')
    }

    const textBox = (element: Element): DOMRect => {
      const range = document.createRange()
      range.selectNodeContents(element)
      return range.getBoundingClientRect()
    }
    const style = getComputedStyle(framed)
    const growth = Number.parseFloat(style.outlineOffset) + Number.parseFloat(style.outlineWidth)
    const box = framed.getBoundingClientRect()
    const inputBox = input.getBoundingClientRect()

    return {
      texts: [label, leftCaption, rightCaption].map((element) => element.textContent?.trim() ?? ''),
      outlinedElements: outlined.length,
      inputHeight: inputBox.height,
      frameCoversInputWidth: box.left <= inputBox.left && box.right >= inputBox.right,
      centreOffset: Math.abs(box.top + box.bottom - inputBox.top - inputBox.bottom) / 2,
      distances: {
        label: box.top - growth - textBox(label).bottom,
        leftCaption: box.left - growth - textBox(leftCaption).right,
        rightCaption: textBox(rightCaption).left - box.right - growth,
        nextRow: nextRow.getBoundingClientRect().top - box.bottom - growth,
      },
    }
  })

for (const viewport of VIEWPORTS) {
  for (const { language, texts } of LANGUAGES) {
    test.describe(`Discovery slider focus outline (${viewport.width}px, ${language})`, () => {
      test.use({ viewport })

      test('frames the slider and keeps clear of everything around it', async ({ page }) => {
        await setupApiMocks(page, { config: { ...listenBrainzConfig, language } })
        await page.goto('/settings')
        await focusSliderByKeyboard(page)

        const focused = await readFocus(page)
        expect(focused).toMatchObject({
          label: 'discovery-slider',
          outlineStyle: 'solid',
          outlineWidth: '2px',
          outlineColor: ACCENT_600,
          clippedBy: [],
        })

        const geometry = await readSliderFocusGeometry(page)
        expect(geometry.texts).toEqual(texts)
        expect(geometry.outlinedElements).toBe(1)
        expect(geometry.inputHeight).toBeGreaterThanOrEqual(MIN_TOUCH_HEIGHT_PX)
        expect(geometry.frameCoversInputWidth).toBe(true)
        expect(geometry.centreOffset).toBeLessThanOrEqual(0.5)
        for (const neighbour of ['label', 'leftCaption', 'rightCaption', 'nextRow'] as const) {
          expect
            .soft(geometry.distances[neighbour], `distance to ${neighbour}`)
            .toBeGreaterThanOrEqual(MIN_DISTANCE_PX[neighbour])
        }
      })
    })
  }
}
