import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { BUILTIN_PROVIDERS, getProviderDef } from "./registry.ts";
import {
  authHeaders,
  buildRequestBody,
  chatUrl,
  listModels,
  normalizeModelList,
  streamChat,
  usesMaxCompletionTokens,
} from "./client.ts";
import { streamWithDegradation } from "../agents/stream.ts";
import type { ProviderConfig, StreamChunk } from "./types.ts";

/** A real OpenAI-compatible endpoint: model discovery plus a streamed completion. */
let server: Server;
let origin = "";
/** Requests the fixture received, so a test can inspect what the client actually sent. */
const received: { path: string; body: any; headers: Record<string, unknown> }[] = [];
/** When set, the next chat request answers 400 with this message. */
let rejectNext: string | null = null;

before(async () => {
  server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      const body = raw ? JSON.parse(raw) : null;
      received.push({ path: url.pathname, body, headers: req.headers as Record<string, unknown> });

      if (req.method === "GET" && url.pathname.endsWith("/models")) {
        const ids =
          url.pathname === "/v1beta/openai/models"
            ? [{ id: "models/gemini-2.5-pro", object: "model" }]
            : [
                {
                  id: "claude-sonnet-4-5",
                  type: "model",
                  display_name: "Claude Sonnet 4.5",
                  max_input_tokens: 200_000,
                  max_tokens: 64_000,
                  capabilities: { image_input: { supported: true } },
                },
              ];
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ object: "list", data: ids }));
        return;
      }

      if (req.method === "POST" && url.pathname.endsWith("/chat/completions")) {
        if (rejectNext) {
          const message = rejectNext;
          rejectNext = null;
          res.writeHead(400, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: { message } }));
          return;
        }
        res.writeHead(200, { "content-type": "text/event-stream" });
        const frames = [
          { choices: [{ delta: { reasoning_content: "thinking" } }] },
          { choices: [{ delta: { content: "Hello" } }] },
          { choices: [{ delta: { content: " world" } }] },
          {
            choices: [
              {
                delta: {
                  tool_calls: [
                    { index: 0, id: "call_1", function: { name: "file_list", arguments: '{"path":"/tmp"}' } },
                  ],
                },
              },
            ],
          },
          { choices: [{ delta: {}, finish_reason: "tool_calls" }] },
          { choices: [], usage: { prompt_tokens: 11, completion_tokens: 4, total_tokens: 15 } },
        ];
        for (const frame of frames) res.write(`data: ${JSON.stringify(frame)}\n\n`);
        res.write("data: [DONE]\n\n");
        res.end();
        return;
      }

      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: "not found" } }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

const NEW_PROVIDERS = ["openai", "anthropic", "gemini"] as const;

test("the three model labs ship as built-in providers", () => {
  for (const id of NEW_PROVIDERS) {
    const def = getProviderDef(id);
    assert.ok(def, `${id} must be registered`);
    assert.equal(def!.id, id);
    assert.equal(def!.requiresKey, true);
    assert.ok(def!.docsUrl, `${id} needs a docsUrl for the provider logo and link`);
    assert.ok(BUILTIN_PROVIDERS.some((provider) => provider.id === id));
  }
  assert.equal(getProviderDef("openai")!.baseUrl, "https://api.openai.com/v1");
  assert.equal(getProviderDef("openai")!.metaKey, "openai");
  assert.equal(getProviderDef("anthropic")!.baseUrl, "https://api.anthropic.com/v1");
  assert.equal(getProviderDef("anthropic")!.metaKey, "anthropic");
  assert.equal(getProviderDef("gemini")!.baseUrl, "https://generativelanguage.googleapis.com/v1beta/openai");
  // models.dev serves Gemini metadata under its `google` key.
  assert.equal(getProviderDef("gemini")!.metaKey, "google");
});

test("each provider resolves the documented chat and model endpoints", () => {
  const config = (id: string): ProviderConfig => {
    const def = getProviderDef(id)!;
    return { id: def.id, name: def.name, baseUrl: def.baseUrl };
  };
  assert.equal(chatUrl(config("openai")), "https://api.openai.com/v1/chat/completions");
  assert.equal(chatUrl(config("anthropic")), "https://api.anthropic.com/v1/chat/completions");
  assert.equal(
    chatUrl(config("gemini")),
    "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
  );
});

test("the API key is sent as a bearer token for all three providers", () => {
  for (const id of NEW_PROVIDERS) {
    const def = getProviderDef(id)!;
    const headers = authHeaders({ id, name: def.name, baseUrl: def.baseUrl, apiKey: "test-key" });
    assert.equal(headers.authorization, "Bearer test-key");
    assert.equal(headers["content-type"], "application/json");
  }
});

test("OpenAI requests use max_completion_tokens; the others keep max_tokens", () => {
  const request = (provider: ProviderConfig) => ({
    provider,
    model: "some-model",
    messages: [{ role: "user" as const, content: "hi" }],
    maxTokens: 4096,
    temperature: 0.3,
  });
  const openai = buildRequestBody(
    request({ id: "openai", name: "OpenAI", baseUrl: "https://api.openai.com/v1", maxCompletionTokens: true }),
    true,
  );
  assert.equal(openai.max_completion_tokens, 4096);
  assert.equal(openai.max_tokens, undefined);
  assert.equal(openai.temperature, 0.3);

  for (const [id, baseUrl] of [
    ["anthropic", "https://api.anthropic.com/v1"],
    ["gemini", "https://generativelanguage.googleapis.com/v1beta/openai"],
  ] as const) {
    const body = buildRequestBody(request({ id, name: id, baseUrl }), true);
    assert.equal(body.max_tokens, 4096, `${id} must send max_tokens`);
    assert.equal(body.max_completion_tokens, undefined, `${id} must not send max_completion_tokens`);
  }

  // A custom provider row pointed at OpenAI gets the same field without the definition flag.
  assert.equal(usesMaxCompletionTokens({ id: "custom_x", name: "x", baseUrl: "https://api.openai.com/v1/" }), true);
  assert.equal(usesMaxCompletionTokens({ id: "custom_y", name: "y", baseUrl: "https://api.anthropic.com/v1" }), false);
});

test("model lists normalise Gemini's prefix and Anthropic's limits", () => {
  const gemini = normalizeModelList({ data: [{ id: "models/gemini-2.5-pro", object: "model" }] });
  assert.equal(gemini.length, 1);
  assert.equal(gemini[0].id, "gemini-2.5-pro");

  const anthropic = normalizeModelList({
    data: [
      {
        id: "claude-sonnet-4-5",
        type: "model",
        display_name: "Claude Sonnet 4.5",
        max_input_tokens: 200_000,
        max_tokens: 64_000,
        capabilities: { image_input: { supported: true } },
      },
    ],
  });
  assert.equal(anthropic[0].name, "Claude Sonnet 4.5");
  assert.equal(anthropic[0].contextWindow, 200_000);
  assert.equal(anthropic[0].maxOutput, 64_000);
  assert.equal(anthropic[0].vision, true);

  // A shape without the Anthropic limit fields must not borrow its `max_tokens` meaning.
  const plain = normalizeModelList({ data: [{ id: "gpt-5", object: "model" }] });
  assert.equal(plain[0].maxOutput, null);
});

test("streaming chat and model discovery work against a real compatible endpoint", async () => {
  for (const id of NEW_PROVIDERS) {
    const def = getProviderDef(id)!;
    received.length = 0;
    const cfg: ProviderConfig = {
      id: def.id,
      name: def.name,
      baseUrl: `${origin}${new URL(def.baseUrl).pathname}`,
      apiKey: "test-key",
      maxCompletionTokens: def.maxCompletionTokens,
    };

    const models = await listModels(cfg, def);
    assert.equal(models.length, 1, `${id}: model discovery`);
    assert.ok(models[0].id);

    const chunks: StreamChunk[] = [];
    for await (const chunk of streamChat({
      provider: cfg,
      model: models[0].id,
      messages: [{ role: "user", content: "hi" }],
      tools: [
        {
          type: "function",
          function: { name: "file_list", description: "list", parameters: { type: "object", properties: {} } },
        },
      ],
      maxTokens: 1024,
    })) {
      chunks.push(chunk);
    }

    const text = chunks.map((chunk) => (chunk.type === "text" ? chunk.text : "")).join("");
    assert.equal(text, "Hello world", `${id}: streamed text`);
    assert.equal(chunks.some((chunk) => chunk.type === "reasoning"), true, `${id}: reasoning delta`);
    const call = chunks.find((chunk) => chunk.type === "tool_call");
    assert.ok(call && call.type === "tool_call" && call.name === "file_list", `${id}: tool call delta`);
    const usage = chunks.find((chunk) => chunk.type === "usage");
    assert.ok(usage && usage.type === "usage" && usage.usage.promptTokens === 11, `${id}: usage`);
    assert.equal(chunks.some((chunk) => chunk.type === "finish"), true, `${id}: finish`);

    const chatRequest = received.find((entry) => entry.path.endsWith("/chat/completions"))!;
    assert.equal(chatRequest.headers.authorization, "Bearer test-key", `${id}: bearer auth`);
    assert.equal(chatRequest.body.stream, true, `${id}: streaming request`);
    assert.equal(Array.isArray(chatRequest.body.tools), true, `${id}: tools sent`);
    if (id === "openai") assert.equal(chatRequest.body.max_completion_tokens, 1024);
    else assert.equal(chatRequest.body.max_tokens, 1024);
  }
});

test("a model that rejects temperature is retried without it instead of failing", async () => {
  const cfg: ProviderConfig = {
    id: "anthropic",
    name: "Anthropic (Claude)",
    baseUrl: `${origin}/v1`,
    apiKey: "test-key",
  };
  received.length = 0;
  rejectNext = "temperature: 0.3 is not supported for this model; omit temperature or use the default.";

  const chunks: StreamChunk[] = [];
  for await (const chunk of streamWithDegradation({
    provider: cfg,
    model: "claude-sonnet-4-5",
    messages: [{ role: "user", content: "hi" }],
    temperature: 0.3,
    maxTokens: 512,
  })) {
    chunks.push(chunk);
  }

  const attempts = received.filter((entry) => entry.path.endsWith("/chat/completions"));
  assert.equal(attempts.length, 2, "one rejected attempt, then a retry");
  assert.equal(attempts[0].body.temperature, 0.3);
  assert.equal(attempts[1].body.temperature, undefined, "temperature dropped on the retry");
  assert.equal(attempts[1].body.max_tokens, 512, "the output limit is kept");
  assert.equal(
    chunks.map((chunk) => (chunk.type === "text" ? chunk.text : "")).join(""),
    "Hello world",
  );
});
