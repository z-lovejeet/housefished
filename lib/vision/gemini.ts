import { type Fetch, parseJson, postJson } from "./http.ts";
import type { Provider } from "./types.ts";

interface GeminiReply {
  steps?: { type?: string; content?: { type?: string; text?: string }[] }[];
}

/**
 * Gemini 3.5 Flash-Lite. On a free key Google may use photos to improve its products and people may read them,
 * so `paid` must be true before it can get a visitor's photo. `store: false` stops Google keeping the request for later turns.
 */
export function gemini(key: string, paid: boolean, doFetch: Fetch = fetch): Provider {
  return {
    name: "Gemini",
    maxPhotos: 10,
    learnsFromInput: !paid,
    async ask(photos, prompt, schema, signal) {
      const images = photos.map((p) => ({ type: "image", data: p.base64, mime_type: p.mime }));
      const reply = (await postJson(doFetch, "Gemini", "https://generativelanguage.googleapis.com/v1beta/interactions",
        { "x-goog-api-key": key, "Api-Revision": "2026-05-20" }, {
          model: "gemini-3.5-flash-lite",
          input: [...images, { type: "text", text: prompt }],
          response_format: { type: "text", mime_type: "application/json", schema },
          store: false,
        }, signal)) as GeminiReply | null;
      const last = reply?.steps?.findLast((s) => s.type === "model_output");
      return parseJson("Gemini", last?.content?.filter((c) => c.type === "text").map((c) => c.text ?? "").join(""));
    },
  };
}
