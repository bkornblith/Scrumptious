import type { Settings, Theme } from '../types';

const KEPT = 'scrumptious.settings';
/** What phones color around the page. */
export const AROUND: Record<Theme, string> = { panels: '#e9eff7', notebook: '#1b1a19', sketchbook: '#e2c4c0' };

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
export const FIRST_THEME = `try{const t=JSON.parse(localStorage.getItem('${KEPT}')).theme??'panels';document.documentElement.dataset.theme=t;document.querySelector('meta[name="theme-color"]').content=${JSON.stringify(AROUND)}[t]}catch{}`;
