import { storage, updateJson } from './storage';

// Cloudflare's free AI has 10,000 units a day for everyone who uses the app. What costs a lot is counted, so that
// there is always some left for importing links. Cloudflare says the units start again at midnight UTC, but it has
// refused requests until 24 hours after they were used.
const recent = (times: number[]) => times.filter((time) => time > Date.now() - 24 * 60 * 60 * 1000);

/** How often something was done in the last 24 hours. `file` is where its times are kept. */
export async function usedToday(file: string): Promise<number> {
  const found = await storage().get(file);
  return found ? recent(JSON.parse(new TextDecoder().decode(found.body))).length : 0;
}

export const countOne = (file: string) => updateJson<number[]>(storage(), file, () => [], (times) => [...recent(times), Date.now()]);
