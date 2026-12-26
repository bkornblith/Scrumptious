// Cloudflare's free AI, for the text of a recipe. label.ts and ingredients.ts say what it is asked.

// Chosen by comparing five free models on 15 recipes: the fewest mistakes, and about 1 second and 32 neurons a recipe.
export const MODEL = '@cf/mistralai/mistral-small-3.1-24b-instruct';
/** The rules decide when there is no answer by then. */
export const TIMEOUT = 5_000;

export const hasAI = () => !!process.env.CLOUDFLARE_AI_TOKEN && !!process.env.R2_ACCOUNT_ID;

export async function askAI(system: string, user: string, signal: AbortSignal, maxTokens = 200, model = MODEL): Promise<string> {
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${process.env.R2_ACCOUNT_ID}/ai/v1/chat/completions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.CLOUDFLARE_AI_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      max_tokens: maxTokens,
      temperature: 0,
    }),
    cache: 'no-store',
    signal,
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Cloudflare AI answered ${response.status}`);
  }
  const body = (await response.json()) as { choices?: { message?: { content?: string | null } }[] };
  return body.choices?.[0]?.message?.content ?? '';
}
