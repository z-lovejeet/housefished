import { ProviderError } from "./types.ts";

export type Fetch = typeof fetch;

/** Posts JSON and turns every way it can go wrong into a ProviderError. Never puts keys or photos in the message. */
export async function postJson(
  doFetch: Fetch, provider: string, url: string, headers: Record<string, string>, body: unknown, signal: AbortSignal,
): Promise<unknown> {
  let response: Response;
  try {
    response = await doFetch(url, {
      method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal,
    });
  } catch {
    if (signal.aborted) throw new ProviderError("timeout", `${provider} took too long`);
    throw new ProviderError("down", `${provider} could not be reached`);
  }
  if (response.status === 429) {
    const wait = Number(response.headers.get("retry-after"));
    throw new ProviderError("quota", `${provider} free limit reached`, Number.isFinite(wait) && wait > 0 ? wait : 60);
  }
  if (response.status === 401 || response.status === 403) throw new ProviderError("key", `${provider} refused the key`);
  if (!response.ok) throw new ProviderError("down", `${provider} answered with status ${response.status}`);
  try {
    return await response.json();
  } catch {
    if (signal.aborted) throw new ProviderError("timeout", `${provider} took too long`);
    throw new ProviderError("bad_answer", `${provider} did not send JSON`);
  }
}

export function parseJson(provider: string, text: unknown): unknown {
  if (typeof text !== "string" || !text.trim()) throw new ProviderError("bad_answer", `${provider} sent an empty answer`);
  try {
    return JSON.parse(text);
  } catch {
    throw new ProviderError("bad_answer", `${provider} sent broken JSON`);
  }
}
