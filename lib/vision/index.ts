import { VisionChain } from "./chain.ts";
import { gemini } from "./gemini.ts";
import { groq } from "./groq.ts";
import type { Provider } from "./types.ts";

type Env = Record<string, string | undefined>;

/** Groq first, then Gemini. A provider without a key is left out. Server only: the keys must never reach the browser. */
export function chainFromEnv(env: Env): VisionChain {
  const providers: Provider[] = [];
  if (env.GROQ_API_KEY) providers.push(groq(env.GROQ_API_KEY));
  if (env.GEMINI_API_KEY) providers.push(gemini(env.GEMINI_API_KEY, env.GEMINI_KEY_IS_PAID === "true"));
  return new VisionChain(providers);
}
