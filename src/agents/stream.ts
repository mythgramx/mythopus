import { streamChat } from "../providers/client.ts";
import type { ChatMessage, ProviderConfig, StreamChunk, ToolSpec } from "../providers/types.ts";
import { createLogger } from "../util/logger.ts";

const log = createLogger("stream");

export interface DegradingStreamOptions {
  provider: ProviderConfig;
  model: string;
  messages: ChatMessage[];
  tools?: ToolSpec[];
  reasoningEffort?: string | null;
  temperature?: number | null;
  maxTokens?: number | null;
  signal?: AbortSignal;
  label?: string;
}

/**
 * Stream a completion, retrying without optional fields a provider rejects (HTTP 400).
 * This is why Mythopus works across many OpenAI-compatible providers.
 */
export async function* streamWithDegradation(opts: DegradingStreamOptions): AsyncGenerator<StreamChunk> {
  let useTools = Boolean(opts.tools?.length);
  let reasoningEffort = opts.reasoningEffort ?? null;
  let maxTokens = opts.maxTokens ?? null;
  // Some models (OpenAI reasoning models, newer Claude models) reject any temperature but the
  // default, so a 400 naming it drops the field instead of failing the turn.
  let temperature = opts.temperature ?? null;
  let extra: Record<string, unknown> = {};

  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      yield* streamChat({
        provider: opts.provider,
        model: opts.model,
        messages: opts.messages,
        tools: useTools ? opts.tools : undefined,
        reasoningEffort,
        temperature: temperature ?? undefined,
        maxTokens: maxTokens ?? undefined,
        signal: opts.signal,
        extraBody: extra,
      });
      return;
    } catch (err: any) {
      if (err?.name === "AbortError") throw err;
      const text = String(err?.body ?? err?.message ?? "");
      const is400 = err?.status === 400 || /400/.test(String(err?.message));
      if (!is400) throw err;
      let changed = false;
      if (useTools && /tool|function/i.test(text)) {
        log.warn(`${opts.label ?? opts.model}: tools unsupported, retrying without tools`);
        useTools = false;
        changed = true;
      }
      if (/stream_options/i.test(text)) {
        extra = { ...extra, stream_options: undefined };
        changed = true;
      }
      if (/reasoning_effort|reasoning/i.test(text) && reasoningEffort) {
        reasoningEffort = null;
        changed = true;
      }
      if (/max_tokens|max_completion_tokens/i.test(text) && maxTokens) {
        maxTokens = null;
        changed = true;
      }
      if (/temperature|top_p/i.test(text) && temperature !== null) {
        log.warn(`${opts.label ?? opts.model}: temperature unsupported for this model, retrying without it`);
        temperature = null;
        changed = true;
      }
      if (!changed) throw err;
    }
  }
  throw new Error("Provider rejected the request after compatibility retries");
}
