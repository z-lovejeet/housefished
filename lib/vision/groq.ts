import { type Fetch, parseJson, postJson } from "./http.ts";
import type { Provider } from "./types.ts";

interface GroqReply {
  choices?: { message?: { content?: string } }[];
}

/** Qwen 3.8 27B on Groq. Limits: 3 photos a request, 2,048 tokens a photo. Groq doesn't keep inputs by default. */
export function groq(key: string, doFetch: Fetch = fetch): Provider {
  return {
    name: "Groq",
    maxPhotos: 3,
    learnsFromInput: false,
    async ask(photos, prompt, schema, signal) {
      const images = photos.map((p) => ({ type: "image_url", image_url: { url: `data:${p.mime};base64,${p.base64}` } }));
      const reply = (await postJson(doFetch, "Groq", "https://api.groq.com/openai/v1/chat/completions", { Authorization: `Bearer ${key}` }, {
        model: "qwen/qwen3.8-27b",
        messages: [{ role: "user", content: [...images, { type: "text", text: prompt }] }],
        response_format: { type: "json_schema", json_schema: { name: "answer", strict: true, schema } },
        reasoning_effort: "none",
        temperature: 0,
        max_completion_tokens: 1024,
      }, signal)) as GroqReply | null;
      return parseJson("Groq", reply?.choices?.[0]?.message?.content);
    },
  };
}
