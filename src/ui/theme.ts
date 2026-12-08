/**
 * Theme preference. Stored in localStorage (synchronous, shared by the popup
 * and dashboard, which have the same extension origin) so the first paint
 * uses the right theme; everything else lives in IndexedDB.
 */
export type ThemePreference = 'system' | 'dark' | 'light';
const KEY = 'konteycodey.theme';

export function getThemePreference(): ThemePreference {
  const v = localStorage.getItem(KEY);
  // Dark-first (PRD §9): dark until the user picks Light or Match system.
  return v === 'dark' || v === 'light' || v === 'system' ? v : 'dark';
}

export function resolveTheme(pref: ThemePreference): 'dark' | 'light' {
  if (pref !== 'system') return pref;
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

export function applyTheme(pref: ThemePreference = getThemePreference()): void {
  document.documentElement.classList.toggle('dark', resolveTheme(pref) === 'dark');
}

export function setThemePreference(pref: ThemePreference): void {
  localStorage.setItem(KEY, pref);
  applyTheme(pref);
}

/** Applies the theme now and follows OS changes / other extension pages. */
export function initTheme(): void {
  applyTheme();
  window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => applyTheme());
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) applyTheme();
  });
}
