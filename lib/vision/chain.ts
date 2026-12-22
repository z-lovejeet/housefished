import { type FailureKind, type Photo, type Provider, ProviderError, type Task } from "./types.ts";

export interface Attempt {
  provider: string;
  failed: FailureKind | "private_photo" | "too_many_photos" | "resting";
}

export type Outcome<T> =
  | { state: "answered"; value: T; by: string; attempts: Attempt[] }
  | { state: "unavailable"; attempts: Attempt[] };

export interface AskOptions {
  /** True for anything a visitor uploaded. Only false for our own test photos. */
  visitorPhotos: boolean;
  timeoutMs?: number;
  now?: () => number;
}

/**
 * Tries each provider in order and returns the first well-formed answer.
 * It only moves on when a provider FAILS. "Can't tell" is a real answer and is kept: asking around until
 * some model says "no window" would create false alarms, the worst mistake this product can make.
 */
export class VisionChain {
  private readonly providers: Provider[];
  private readonly restingUntil = new Map<string, number>();

  constructor(providers: Provider[]) {
    this.providers = providers;
  }

  async ask<T>(photos: Photo[], task: Task<T>, options: AskOptions): Promise<Outcome<T>> {
    const { visitorPhotos, timeoutMs = 20_000, now = Date.now } = options;
    const attempts: Attempt[] = [];
    for (const provider of this.providers) {
      const skip = this.reasonToSkip(provider, photos.length, visitorPhotos, now());
      if (skip) {
        attempts.push({ provider: provider.name, failed: skip });
        continue;
      }
      try {
        const answer = await provider.ask(photos, task.prompt, task.schema, AbortSignal.timeout(timeoutMs));
        return { state: "answered", value: task.parse(answer), by: provider.name, attempts };
      } catch (error) {
        const failure = error instanceof ProviderError ? error : new ProviderError("bad_answer", "answer broke the format");
        if (failure.retryAfterSeconds) this.restingUntil.set(provider.name, now() + failure.retryAfterSeconds * 1000);
        attempts.push({ provider: provider.name, failed: failure.kind });
      }
    }
    return { state: "unavailable", attempts };
  }

  private reasonToSkip(provider: Provider, photos: number, visitorPhotos: boolean, now: number): Attempt["failed"] | null {
    if (visitorPhotos && provider.learnsFromInput) return "private_photo";
    if (photos > provider.maxPhotos) return "too_many_photos";
    if ((this.restingUntil.get(provider.name) ?? 0) > now) return "resting";
    return null;
  }
}
