export const BUTTON_BASE_CLASS =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50'

export const BUTTON_PRIMARY_CLASS = `${BUTTON_BASE_CLASS} bg-accent-fill text-white hover:bg-accent-fill-hover`

export const BUTTON_SECONDARY_CLASS = `${BUTTON_BASE_CLASS} border border-border-strong bg-surface text-text-secondary hover:bg-surface-hover`

export const BUTTON_DANGER_CLASS = `${BUTTON_BASE_CLASS} border border-error/40 bg-surface text-error-content hover:bg-error/10`

export const ICON_BUTTON_CLASS =
  'flex min-h-11 min-w-11 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-surface-sunken hover:text-text active:opacity-50 disabled:cursor-not-allowed disabled:opacity-50'
