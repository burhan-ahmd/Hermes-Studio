export type ThemeId =
  | 'hermes-os'
  | 'hermes-official'
  | 'hermes-classic'
  | 'hermes-slate'
  | 'hermes-mono'

export const THEMES: Array<{
  id: ThemeId
  label: string
  description: string
  icon: string
}> = [
  {
    id: 'hermes-os',
    label: 'Muse White',
    description: 'Premium white, teal + indigo (default)',
    icon: '◈',
  },
  {
    id: 'hermes-official',
    label: 'Midnight Indigo',
    description: 'Deep navy with violet glow',
    icon: '⚕',
  },
  {
    id: 'hermes-classic',
    label: 'Royal Bronze',
    description: 'Charcoal with gold bronze accents',
    icon: '🔶',
  },
  {
    id: 'hermes-slate',
    label: 'Ocean Emerald',
    description: 'Deep ocean teal, emerald accents',
    icon: '🔷',
  },
  {
    id: 'hermes-mono',
    label: 'Graphite Mono',
    description: 'Pure black graphite, silver accents',
    icon: '◐',
  },
]

const STORAGE_KEY = 'hermes-theme'
const DEFAULT_THEME: ThemeId = 'hermes-os'
const THEME_SET = new Set<ThemeId>(THEMES.map((theme) => theme.id))

export function isValidTheme(
  value: string | null | undefined,
): value is ThemeId {
  return typeof value === 'string' && THEME_SET.has(value as ThemeId)
}

export function getTheme(): ThemeId {
  if (typeof window === 'undefined') return DEFAULT_THEME
  const stored = localStorage.getItem(STORAGE_KEY)
  return isValidTheme(stored) ? stored : DEFAULT_THEME
}

export function setTheme(theme: ThemeId): void {
  const root = document.documentElement
  root.setAttribute('data-theme', theme)
  root.classList.remove('light', 'system')
  root.classList.add('dark')
  root.style.setProperty('color-scheme', 'dark')
  localStorage.setItem(STORAGE_KEY, theme)
}
