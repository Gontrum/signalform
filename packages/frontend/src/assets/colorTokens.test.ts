import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { compile } from 'tailwindcss'

const mainCss = readFileSync(resolve(import.meta.dirname, 'main.css'), 'utf8')
const tailwindCss = readFileSync(
  createRequire(import.meta.url).resolve('tailwindcss/index.css'),
  'utf8',
)

const lightValues = {
  canvas: '#fafafa',
  surface: '#ffffff',
  'surface-raised': '#ffffff',
  'surface-suggestion': '#f5f5f5',
  'surface-hover': '#fafafa',
  'surface-sunken': '#f5f5f5',
  track: '#e5e5e5',
  scrim: 'rgb(23 23 23 / 0.4)',
  ink: '#0a0a0a',
  text: '#171717',
  'text-body': '#262626',
  'text-secondary': '#404040',
  'text-muted': '#525252',
  'text-faint': '#737373',
  border: '#e5e5e5',
  'border-subtle': '#f5f5f5',
  'border-strong': '#d4d4d4',
  'border-hover': '#a3a3a3',
  selected: '#171717',
  'on-selected': '#ffffff',
  accent: '#2563eb',
  'accent-fill': '#2563eb',
  'accent-fill-hover': '#1d4ed8',
  'accent-strong': '#1d4ed8',
  'accent-strong-hover': '#1e3a8a',
  'accent-tint': '#eff6ff',
  'accent-tint-strong': '#dbeafe',
  'accent-border': '#bfdbfe',
  'accent-border-hover': '#93c5fd',
  'accent-border-strong': '#60a5fa',
  'accent-marker': '#3b82f6',
  'cover-from': '#60a5fa',
  'cover-to': '#2563eb',
  'cover-ink': '#171717',
  success: '#10b981',
  warning: '#f59e0b',
  error: '#ef4444',
  'success-content': '#065f46',
  'warning-content': '#92400e',
  'error-content': '#991b1b',
} as const

const fixedTokens = ['cover-ink', 'success', 'warning', 'error'] as const

const darkValues = {
  canvas: '#0f0f0f',
  surface: '#171717',
  'surface-raised': '#212121',
  'surface-suggestion': '#212121',
  'surface-hover': '#262626',
  'surface-sunken': '#2a2a2a',
  track: '#404040',
  scrim: 'rgb(0 0 0 / 0.6)',
  ink: '#f5f5f5',
  text: '#f5f5f5',
  'text-body': '#e5e5e5',
  'text-secondary': '#d4d4d4',
  'text-muted': '#b3b3b3',
  'text-faint': '#a3a3a3',
  border: '#333333',
  'border-subtle': '#262626',
  'border-strong': '#525252',
  'border-hover': '#737373',
  selected: '#f5f5f5',
  'on-selected': '#171717',
  accent: '#60a5fa',
  'accent-fill': '#2563eb',
  'accent-fill-hover': '#1d4ed8',
  'accent-strong': '#93c5fd',
  'accent-strong-hover': '#bfdbfe',
  'accent-tint': '#1e2a44',
  'accent-tint-strong': '#2a3b60',
  'accent-border': '#2f4672',
  'accent-border-hover': '#3b5f9e',
  'accent-border-strong': '#60a5fa',
  'accent-marker': '#60a5fa',
  'cover-from': '#3b5f9e',
  'cover-to': '#1e3a8a',
  'success-content': '#6ee7b7',
  'warning-content': '#fcd34d',
  'error-content': '#fca5a5',
} as const

const utilities = [
  ['bg-surface', 'background-color: var(--color-surface);'],
  ['text-text-muted', 'color: var(--color-text-muted);'],
  ['border-border', 'border-color: var(--color-border);'],
  ['bg-scrim', 'background-color: var(--color-scrim);'],
  ['accent-accent-marker', 'accent-color: var(--color-accent-marker);'],
] as const

const compileCss = async (candidates: readonly string[]): Promise<string> => {
  const compiler = await compile(mainCss, {
    loadStylesheet: async (id, base) => ({ path: id, base, content: tailwindCss }),
  })
  return compiler.build([...candidates])
}

const darkBlock = /^@media \(prefers-color-scheme: dark\) \{\n([\s\S]*?)^\}/m

const declarationsOf = (css: string, name: string): readonly string[] =>
  css
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith(`--color-${name}:`))

const tokenNamesIn = (css: string): readonly string[] =>
  [...css.matchAll(/^\s*--color-([\w-]+):/gm)].flatMap(([, name]) => (name ? [name] : []))

describe('semantic colour tokens', () => {
  let css = ''
  let lightCss = ''
  let darkCss = ''

  beforeAll(async () => {
    css = await compileCss([
      ...Object.keys(lightValues).map((name) => `bg-${name}`),
      ...utilities.map(([className]) => className),
    ])
    darkCss = darkBlock.exec(css)?.[1] ?? ''
    lightCss = css.replace(darkBlock, '')
  })

  it.each(Object.entries(lightValues))('defines %s as %s in light', (name, value) => {
    expect(declarationsOf(lightCss, name)).toEqual([`--color-${name}: ${value};`])
  })

  it.each(Object.entries(darkValues))('defines %s as %s in dark', (name, value) => {
    expect(declarationsOf(darkCss, name)).toEqual([`--color-${name}: ${value};`])
  })

  it('covers every token of main.css, and all but the fixed ones have a dark value', () => {
    const darkSource = darkBlock.exec(mainCss)?.[1] ?? ''
    const lightNames = tokenNamesIn(mainCss.replace(darkBlock, ''))

    expect([...lightNames].sort()).toEqual(Object.keys(lightValues).sort())
    expect([...tokenNamesIn(darkSource), ...fixedTokens].sort()).toEqual([...lightNames].sort())
  })

  it('lets native controls follow the system scheme', () => {
    expect(css).toMatch(/^:root \{\n\s*color-scheme: light dark;\n\}/m)
  })

  it.each([
    ['bg-surface/85', 'surface', 85],
    ['bg-ink/5', 'ink', 5],
    ['bg-accent-tint/20', 'accent-tint', 20],
  ] as const)(
    '%s mixes the live token, not only its light value',
    async (className, name, percent) => {
      const compiled = await compileCss([className])

      expect(compiled).toContain(
        `color-mix(in oklab, var(--color-${name}) ${percent}%, transparent)`,
      )
    },
  )

  it.each(utilities)('%s generates %s', (className, declaration) => {
    const rule = css.split(`.${className} {`)[1]?.split('}')[0]?.trim()

    expect(rule).toBe(declaration)
  })
})
