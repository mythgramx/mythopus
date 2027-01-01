import type { ProviderDef } from "./types.ts";

/**
 * Google Gemini — Google's official OpenAI-compatibility endpoint.
 *
 * It exposes `/chat/completions` (streaming, tool calling, image parts, `reasoning_effort`) and
 * `/models` for discovery. The list returns ids carrying a `models/` prefix; the model normaliser
 * strips it so the id can be sent straight back as the `model` field.
 */
export const gemini: ProviderDef = {
  id: "gemini",
  name: "Google Gemini",
  baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
  requiresKey: true,
  docsUrl: "https://ai.google.dev/gemini-api/docs/openai",
  description: "Gemini models through Google's OpenAI-compatible endpoint.",
  metaKey: "google",
};

export default gemini;
