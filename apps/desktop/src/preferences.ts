import type { Language } from './i18n';

export type Theme = 'light' | 'dark';

const LANGUAGE_KEY = 'kaiwerk.language';
const THEME_KEY = 'kaiwerk.theme';

export function readLanguage(): Language {
  const saved = localStorage.getItem(LANGUAGE_KEY);
  if (saved === 'de' || saved === 'en') return saved;
  return navigator.language.toLowerCase().startsWith('de') ? 'de' : 'en';
}

export function readTheme(): Theme {
  const saved = localStorage.getItem(THEME_KEY);
  // The glowing appearance on black is the standard, whatever Windows is set to.
  return saved === 'light' ? 'light' : 'dark';
}

export function saveLanguage(language: Language): void {
  localStorage.setItem(LANGUAGE_KEY, language);
}

export function saveTheme(theme: Theme): void {
  localStorage.setItem(THEME_KEY, theme);
}
