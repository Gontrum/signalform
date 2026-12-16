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

describe('semantic colour tokens', () => {
  let css = ''

  beforeAll(async () => {
    css = await compileCss([
      ...Object.keys(lightValues).map((name) => `bg-${name}`),
      ...utilities.map(([className]) => className),
    ])
  })

  it.each(Object.entries(lightValues))('defines %s as %s', (name, value) => {
    const declarations = css
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.startsWith(`--color-${name}:`))

    expect(declarations).toEqual([`--color-${name}: ${value};`])
  })

  it.each(utilities)('%s generates %s', (className, declaration) => {
    const rule = css.split(`.${className} {`)[1]?.split('}')[0]?.trim()

    expect(rule).toBe(declaration)
  })
})
