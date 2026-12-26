export const APP_NAME = 'Scrumptious';

export function duration(minutes: number): string {
  if (!minutes) return '';
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} hr${rest ? ` ${rest} min` : ''}`;
}

/** An absolute http(s) address, or '' when the text can't be one. */
export function webAddress(value: string): string {
  const text = value.trim();
  if (!text || /\s/.test(text)) return '';
  const full = /^https?:\/\//i.test(text) ? text : /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(text) ? '' : `https://${text}`;
  try {
    return full && new URL(full).hostname.includes('.') ? new URL(full).href : '';
  } catch {
    return '';
  }
}

export function hostOf(value: string): string {
  const address = webAddress(value);
  return address ? new URL(address).hostname.replace(/^www\./, '') : '';
}

/** Whether something typed in the search field is a link rather than a search. */
export function looksLikeLink(value: string): boolean {
  const text = value.trim();
  return /^(https?:\/\/|www\.)|^[\w-]+(\.[\w-]+)+\//i.test(text) && hostOf(text) !== '';
}

/** Where a picture is, or a pencil sketch of it. */
export const pictureUrl = (name: string, sketched = false) => `/api/pictures/${name}${sketched ? '?sketch=3' : ''}`;

export const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
