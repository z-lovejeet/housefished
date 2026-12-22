/** Shared types for asking a vision model about photos. */

export interface Photo {
  mime: "image/jpeg" | "image/png" | "image/webp";
  base64: string;
}

export type JsonSchema = Record<string, unknown>;

/** One question with a fixed answer format. `parse` throws if the answer breaks the format. */
export interface Task<T> {
  prompt: string;
  schema: JsonSchema;
  parse: (answer: unknown) => T;
}

export interface Provider {
  name: string;
  maxPhotos: number;
  /** True if the company may use what we send to improve its products. Such a provider never gets a visitor's photo. */
  learnsFromInput: boolean;
  ask: (photos: Photo[], prompt: string, schema: JsonSchema, signal: AbortSignal) => Promise<unknown>;
}

export type FailureKind = "quota" | "timeout" | "key" | "down" | "bad_answer";

export class ProviderError extends Error {
  readonly kind: FailureKind;
  readonly retryAfterSeconds: number | undefined;

  constructor(kind: FailureKind, message: string, retryAfterSeconds?: number) {
    super(message);
    this.name = "ProviderError";
    this.kind = kind;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}
