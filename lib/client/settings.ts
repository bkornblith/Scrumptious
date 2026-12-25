import type { Settings, Theme } from '../types';

const KEPT = 'scrumptious.settings';
/** What phones color around the page. */
const AROUND: Record<Theme, string> = { panels: '#e9eff7', notebook: '#1b1a19' };

/** The settings this browser last had, if any. */
export function lastSettings(): Partial<Settings> | null {
  try {
    return JSON.parse(localStorage.getItem(KEPT) ?? 'null');
  } catch {
    return null; // Nothing usable was kept.
  }
}

export function keepLast(settings: Settings): void {
  try {
    localStorage.setItem(KEPT, JSON.stringify(settings));
  } catch {
    // Private windows can refuse storage.
  }
}

export function wearTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', AROUND[theme]);
}

/** Runs before anything is drawn, so a page never shows in one theme and then changes to another. */
export const FIRST_THEME = `try{if(JSON.parse(localStorage.getItem('${KEPT}')).theme==='notebook')document.documentElement.dataset.theme='notebook'}catch{}`;
