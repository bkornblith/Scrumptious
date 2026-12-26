import type { Settings, Theme } from '../types';

const KEPT = 'scrumptious.settings';
/** What phones color around the page. */
export const AROUND: Record<Theme, string> = { panels: '#e9eff7', sketchbook: '#e2c4c0' };

/** The settings this browser last had, if any. A theme that has since been removed becomes Panels. */
export function lastSettings(): Partial<Settings> | null {
  try {
    const last = JSON.parse(localStorage.getItem(KEPT) ?? 'null') as Partial<Settings> | null;
    return last && { ...last, theme: last.theme && last.theme in AROUND ? last.theme : 'panels' };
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
export const FIRST_THEME = `try{const a=${JSON.stringify(AROUND)},k=JSON.parse(localStorage.getItem('${KEPT}')).theme,t=k in a?k:'panels';document.documentElement.dataset.theme=t;document.querySelector('meta[name="theme-color"]').content=a[t]}catch{}`;
