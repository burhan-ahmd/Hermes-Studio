export type ThemeId =
  | 'nexora-white'
  | 'nexora-dark'

export const THEMES: Array<{
  id: ThemeId
  label: string
  description: string
  icon: string
}> = [
  {
    id: 'nexora-white',
    label: 'White',
    description: 'Clean premium white, Muse jaisi (default)',
    icon: '◈',
  },
  {
    id: 'nexora-dark',
    label: 'Dark',
    description: 'Elegant deep dark, soft indigo glow',
    icon: '✦',
  },
]

const STORAGE_KEY = 'nexora-theme'
const DEFAULT_THEME: ThemeId = 'nexora-white'
const THEME_SET = new Set<ThemeId>(THEMES.map((theme) => theme.id))

export function isValidTheme(
  value: string | null | undefined,
): value is ThemeId {
  return typeof value === 'string' && THEME_SET.has(value as ThemeId)
}

export function getTheme(): ThemeId {
  if (typeof window === 'undefined') return DEFAULT_THEME
  const stored = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('hermes-theme')
  if (stored === 'hermes-os') return 'nexora-white'
  if (stored && stored.startsWith('hermes-')) return 'nexora-dark'
  return isValidTheme(stored) ? stored : DEFAULT_THEME
}

export function setTheme(theme: ThemeId): void {
  const root = document.documentElement
  root.setAttribute('data-theme', theme)
  const dark = theme === 'nexora-dark'
  root.classList.remove('light', 'system', 'dark')
  root.classList.add(dark ? 'dark' : 'light')
  root.style.setProperty('color-scheme', dark ? 'dark' : 'light')
  localStorage.setItem(STORAGE_KEY, theme)
}
