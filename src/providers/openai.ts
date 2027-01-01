import type { ProviderDef } from "./types.ts";

/**
 * OpenAI — the native Chat Completions API.
 *
 * Reasoning models (o-series, gpt-5 and later) reject `max_tokens` and want
 * `max_completion_tokens`, and reject any `temperature` but the default. The request builder
 * honours `maxCompletionTokens` here, and the compatibility stream drops `temperature` when a
 * model refuses it, so one provider row works for every OpenAI model.
 */
export const openai: ProviderDef = {
  id: "openai",
  name: "OpenAI",
  baseUrl: "https://api.openai.com/v1",
  requiresKey: true,
  docsUrl: "https://platform.openai.com/docs",
  description: "GPT and reasoning models from OpenAI (api.openai.com).",
  metaKey: "openai",
  maxCompletionTokens: true,
};

export default openai;
