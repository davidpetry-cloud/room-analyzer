export const THEMES = [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']] as const;
export type Theme = (typeof THEMES)[number][0];
const KEY = 'room-analyzer.theme';

/** Auto when nothing is saved, or when the browser refuses to say. */
export function loadTheme(): Theme {
  try {
    const saved = localStorage.getItem(KEY);
    return THEMES.find(([id]) => id === saved)?.[0] ?? 'auto';
  } catch {
    return 'auto';
  }
}

export function applyTheme(theme: Theme) {
  if (theme === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // The theme still changes; it just isn't remembered.
  }
}
