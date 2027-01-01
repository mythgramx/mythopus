import type { ProviderDef } from "./types.ts";

/**
 * Anthropic — Claude through Anthropic's OpenAI SDK compatibility layer.
 *
 * The layer exposes `POST /v1/chat/completions`, accepts the developer API key as a bearer
 * token and answers `GET /v1/models`, so streaming, tool calling and model discovery all use the
 * same code path as every other provider. `reasoning_effort` is ignored by the layer, and a
 * `temperature` below the default is rejected on newer models — the compatibility stream drops
 * that field and retries instead of failing the run.
 */
export const anthropic: ProviderDef = {
  id: "anthropic",
  name: "Anthropic (Claude)",
  baseUrl: "https://api.anthropic.com/v1",
  requiresKey: true,
  docsUrl: "https://docs.anthropic.com/en/api/openai-sdk",
  description: "Claude models through Anthropic's OpenAI-compatible endpoint.",
  metaKey: "anthropic",
};

export default anthropic;
