// Interface preferences (theme, tips). Kept under the "ajedrez." prefix so they travel with the progress backup.

export type Theme = 'auto' | 'light' | 'dark'
export type UiPrefs = { theme: Theme; tipsHidden: boolean; welcomed: boolean }

// index.html reads the same key before first paint to avoid a flash of the wrong theme.
const KEY = 'ajedrez.ui.v1'
const DEFAULTS: UiPrefs = { theme: 'auto', tipsHidden: false, welcomed: false }

export function loadUi(): UiPrefs {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {
    return { ...DEFAULTS }
  }
}

export function saveUi(p: UiPrefs) {
  localStorage.setItem(KEY, JSON.stringify(p))
}

export function applyTheme(t: Theme) {
  if (t === 'auto') document.documentElement.removeAttribute('data-theme')
  else document.documentElement.setAttribute('data-theme', t)
}
