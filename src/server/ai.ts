/**
 * Tiny OpenAI-compatible chat client — the AI backend for mock interviews.
 *
 * Provider-agnostic on purpose: Gemini (default, free tier), Groq, OpenRouter
 * and Ollama all speak the same `/chat/completions` wire format, so swapping
 * is just `AI_BASE_URL` + `MOCK_MODEL` in env. Native `fetch` only — no SDK,
 * nothing here can end up in a client bundle (it reads server env).
 *
 * Three entry points:
 *   isAiConfigured()  — lobby uses this to show a setup blocker, not a 500
 *   streamChat(...)   — async generator of text deltas, then a usage summary
 *   completeJson(...) — one-shot JSON reply validated against a Zod schema,
 *                       with one repair retry if the model returns bad JSON
 */
import type { z } from "zod";
import { env } from "@/env";

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type Usage = { tokensIn: number; tokensOut: number };

export type StreamEvent =
  { type: "delta"; text: string } | { type: "done"; text: string; usage: Usage };

/** Thrown for provider-level failures (bad key, rate limit, 5xx, timeout). */
export class AiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "AiError";
  }
}

export function isAiConfigured(): boolean {
  return !!env.AI_API_KEY;
}

export function aiModelName(): string {
  return env.MOCK_MODEL;
}

// ── Wire types (the subset we read) ──────────────────────────────

type CompletionChunk = {
  choices?: Array<{ delta?: { content?: string | null } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
};

type CompletionResponse = {
  choices?: Array<{ message?: { content?: string | null } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
};

// ── Request plumbing ─────────────────────────────────────────────

function baseBody(messages: ChatMessage[], maxTokens: number, model = env.MOCK_MODEL) {
  return {
    model,
    messages,
    // Thinking models (Gemini 2.5) count reasoning tokens against this cap,
    // so callers pass generous limits and the prompts enforce brevity.
    max_tokens: maxTokens,
    ...(env.MOCK_REASONING_EFFORT
      ? { reasoning_effort: env.MOCK_REASONING_EFFORT }
      : {}),
  };
}

/**
 * Turn a non-2xx response into an AiError with a message the UI can show.
 * Rate limits get a friendly line since free tiers hit them in normal use.
 */
async function toAiError(res: Response): Promise<AiError> {
  let detail = res.statusText;
  try {
    const text = await res.text();
    try {
      const json = JSON.parse(text) as
        { error?: { message?: string } } | Array<{ error?: { message?: string } }>;
      const first = Array.isArray(json) ? json[0] : json;
      detail = first?.error?.message ?? text.slice(0, 200);
    } catch {
      detail = text.slice(0, 200) || detail;
    }
  } catch {
    /* body unreadable — keep statusText */
  }
  if (res.status === 429) {
    return new AiError(
      "The AI provider is rate-limiting us (free-tier quota). Wait a minute and try again.",
      429,
    );
  }
  if (res.status === 401 || res.status === 403) {
    return new AiError(
      "The AI provider rejected the API key — check AI_API_KEY in .env.local.",
      res.status,
    );
  }
  return new AiError(`AI provider error ${res.status}: ${detail}`, res.status);
}

async function post(body: unknown, signal?: AbortSignal): Promise<Response> {
  if (!env.AI_API_KEY) {
    throw new AiError("AI_API_KEY is not set — add one to .env.local.");
  }
  let res: Response;
  try {
    res = await fetch(`${env.AI_BASE_URL.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${env.AI_API_KEY}`,
      },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "TimeoutError") {
      throw new AiError("The AI provider took too long to respond.");
    }
    if (err instanceof Error && err.name === "AbortError") throw err;
    throw new AiError(
      `Couldn't reach the AI provider: ${err instanceof Error ? err.message : "network error"}`,
    );
  }
  if (!res.ok) throw await toAiError(res);
  return res;
}

// ── Streaming ────────────────────────────────────────────────────

/**
 * Stream a chat completion. Yields `delta` events as tokens arrive, then a
 * single `done` event with the full text + token usage. Usage falls back to
 * zeros when the provider doesn't report it on streams.
 */
export async function* streamChat({
  messages,
  maxTokens = 2048,
  signal,
}: {
  messages: ChatMessage[];
  maxTokens?: number;
  signal?: AbortSignal;
}): AsyncGenerator<StreamEvent> {
  const res = await post(
    {
      ...baseBody(messages, maxTokens),
      stream: true,
      stream_options: { include_usage: true },
    },
    signal,
  );
  if (!res.body) throw new AiError("AI provider returned an empty stream.");

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let full = "";
  const usage: Usage = { tokensIn: 0, tokensOut: 0 };

  // SSE frames are separated by a blank line; each data line is one JSON
  // chunk, terminated by `data: [DONE]`.
  outer: while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let sep: number;
    while ((sep = buffer.search(/\r?\n\r?\n/)) !== -1) {
      const frame = buffer.slice(0, sep);
      buffer = buffer.slice(sep).replace(/^\r?\n\r?\n/, "");
      for (const line of frame.split(/\r?\n/)) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") break outer;
        let chunk: CompletionChunk;
        try {
          chunk = JSON.parse(data) as CompletionChunk;
        } catch {
          continue; // keep-alive / partial junk — skip
        }
        const text = chunk.choices?.[0]?.delta?.content;
        if (text) {
          full += text;
          yield { type: "delta", text };
        }
        if (chunk.usage) {
          usage.tokensIn = chunk.usage.prompt_tokens ?? usage.tokensIn;
          usage.tokensOut = chunk.usage.completion_tokens ?? usage.tokensOut;
        }
      }
    }
  }
  reader.releaseLock();

  yield { type: "done", text: full.trim(), usage };
}

/** Non-streamed plain-text completion (used for the interviewer opener). */
export async function completeText({
  messages,
  maxTokens = 2048,
  timeoutMs = 30_000,
}: {
  messages: ChatMessage[];
  maxTokens?: number;
  timeoutMs?: number;
}): Promise<{ text: string; usage: Usage }> {
  const res = await post(baseBody(messages, maxTokens), AbortSignal.timeout(timeoutMs));
  const data = (await res.json()) as CompletionResponse;
  return {
    text: (data.choices?.[0]?.message?.content ?? "").trim(),
    usage: {
      tokensIn: data.usage?.prompt_tokens ?? 0,
      tokensOut: data.usage?.completion_tokens ?? 0,
    },
  };
}

// ── Structured JSON ──────────────────────────────────────────────

/** Strip ```json fences some models wrap around JSON-mode output anyway. */
function extractJson(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced) return fenced[1].trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  return start !== -1 && end > start ? text.slice(start, end + 1) : text;
}

/**
 * One-shot completion that must return JSON matching `schema`. Uses the
 * widely-supported `json_object` response format (not every provider takes
 * `json_schema`), so the prompt must describe the shape. If parsing or
 * validation fails, we retry once with the error fed back to the model.
 */
export async function completeJson<T>({
  messages,
  schema,
  maxTokens = 4096,
  timeoutMs = 45_000,
  model,
}: {
  messages: ChatMessage[];
  schema: z.ZodType<T>;
  maxTokens?: number;
  timeoutMs?: number;
  /** Override env.MOCK_MODEL for this call. */
  model?: string;
}): Promise<{ data: T; usage: Usage }> {
  const usage: Usage = { tokensIn: 0, tokensOut: 0 };
  let convo = messages;
  let lastError = "";

  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await post(
      {
        ...baseBody(convo, maxTokens, model),
        response_format: { type: "json_object" },
      },
      AbortSignal.timeout(timeoutMs),
    );
    const body = (await res.json()) as CompletionResponse;
    usage.tokensIn += body.usage?.prompt_tokens ?? 0;
    usage.tokensOut += body.usage?.completion_tokens ?? 0;
    const raw = body.choices?.[0]?.message?.content ?? "";

    try {
      const parsed = schema.safeParse(JSON.parse(extractJson(raw)));
      if (parsed.success) return { data: parsed.data, usage };
      lastError = parsed.error.message;
    } catch (err) {
      lastError = err instanceof Error ? err.message : "invalid JSON";
    }

    convo = [
      ...messages,
      { role: "assistant", content: raw },
      {
        role: "user",
        content: `That reply was not valid for the required JSON shape (${lastError.slice(0, 500)}). Reply again with ONLY the corrected JSON object.`,
      },
    ];
  }

  throw new AiError(`AI returned malformed feedback: ${lastError.slice(0, 200)}`);
}

/**
 * Free-tier Gemini models regularly return 503 "high demand" / 429. Try each
 * model twice with backoff on those; move to the next model on other errors.
 */
export async function withModelFallback<T>(models: string[], run: (model: string) => Promise<T>): Promise<T> {
  let last: unknown;
  for (const model of [...new Set(models)]) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await run(model);
      } catch (err) {
        last = err;
        const status = (err as { status?: unknown }).status;
        const transient = status === 429 || status === 500 || status === 503 || status === 504;
        if (!transient) break;
        await new Promise((r) => setTimeout(r, 4000 * (attempt + 1)));
      }
    }
  }
  throw last;
}
