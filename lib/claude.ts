import Anthropic from "@anthropic-ai/sdk";
import { prisma } from "@/lib/prisma";

// One client for the whole app (reads ANTHROPIC_API_KEY from the environment)
export const claude = new Anthropic();

export type ClaudeModel = "claude-opus-5-5" | "claude-sonnet-5-5" | "claude-haiku-5-5";
type Effort = "low" | "medium" | "high" | "xhigh" | "max";
type Content = Anthropic.Beta.BetaContentBlockParam[];

// Why a Claude call didn't produce usable output, in words we can show staff
export class ClaudeOutputError extends Error {
  constructor(
    message: string,
    public reason: "refusal" | "max_tokens" | "invalid_json" | "empty",
  ) {
    super(message);
    this.name = "ClaudeOutputError";
  }
}

type BaseOptions = {
  model: ClaudeModel;
  // Either a single user message's content, or a whole conversation
  content?: Content;
  messages?: Anthropic.Beta.BetaMessageParam[];
  system?: string;
  maxTokens?: number;
  // Extraction jobs work well at low effort and stay inside Railway's 60s request limit
  effort?: Effort;
  // Which feature this is for, for the usage record (Hub Settings → System Status)
  feature?: string;
  // Apps stage 11: a client with its own key (Ask Claude uses APPS_ANTHROPIC_API_KEY), and the call's tokens
  client?: Anthropic;
  onUsage?: (model: string, usage: Anthropic.Beta.BetaUsage) => void;
};

/** Record a call's tokens by feature (audit round 2). Never throws: a usage row mustn't break the job. */
function recordUsage(feature: string, model: string, usage: Anthropic.Beta.BetaUsage | undefined, ok: boolean) {
  if (!usage) return;
  prisma.aiUsage.create({
    data: {
      feature, model, ok,
      inputTokens: usage.input_tokens ?? 0, outputTokens: usage.output_tokens ?? 0,
      cacheReadTokens: usage.cache_read_input_tokens ?? 0, cacheWriteTokens: usage.cache_creation_input_tokens ?? 0,
    },
  }).catch(() => {});
}

// Sends the request as a stream (no HTTP timeouts on long replies) and checks why it stopped.
async function run(opts: BaseOptions & { format?: Anthropic.Beta.BetaJSONOutputFormat }) {
  const usesFallback = opts.model !== "claude-haiku-5-5"; // Haiku has no server-side fallback
  const stream = (opts.client ?? claude).beta.messages.stream({
    model: opts.model,
    max_tokens: opts.maxTokens ?? 16000,
    ...(opts.system ? { system: opts.system } : {}),
    messages: opts.messages ?? [{ role: "user", content: opts.content ?? [] }],
    output_config: {
      effort: opts.effort ?? "low",
      ...(opts.format ? { format: opts.format } : {}),
    },
    // If the model declines on safety grounds, the API retries on a suitable model in the same call
    ...(usesFallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
  });
  const message = await stream.finalMessage();
  recordUsage(opts.feature ?? "other", message.model ?? opts.model, message.usage, message.stop_reason !== "refusal" && message.stop_reason !== "max_tokens");
  if (message.usage) opts.onUsage?.(message.model ?? opts.model, message.usage);

  if (message.stop_reason === "refusal") {
    throw new ClaudeOutputError("Claude declined to process this document.", "refusal");
  }
  if (message.stop_reason === "max_tokens") {
    throw new ClaudeOutputError("The document was too long to process in one go; the reply was cut off.", "max_tokens");
  }
  const text = message.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map(b => b.text)
    .join("")
    .trim();
  if (!text) throw new ClaudeOutputError("Claude returned an empty reply.", "empty");
  return text;
}

/**
 * Ask Claude for JSON matching `schema` (structured outputs: the reply is constrained to the schema).
 * The schema's top level must be an object. Throws ClaudeOutputError if the reply is unusable.
 */
export async function extractJson<T>(opts: BaseOptions & { schema: Record<string, unknown> }): Promise<T> {
  const text = await run({ ...opts, format: { type: "json_schema", schema: opts.schema } });
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ClaudeOutputError("Claude's reply wasn't valid JSON.", "invalid_json");
  }
}

/** Plain-text reply (e.g. meeting minutes, answers), with the same stop checks. */
export async function generateText(opts: BaseOptions): Promise<string> {
  return run(opts);
}

export type ToolSpec = { name: string; description: string; input_schema: Record<string, unknown> };

/**
 * A conversation where Claude may call our own read-only tools (Ask across live data, Dec 2026).
 * `handle` runs each call and returns the text sent back as its result. Stops after `maxTurns`
 * rounds of tool calls; returns Claude's final text. Same stop checks as the other helpers.
 */
export async function runWithTools(opts: BaseOptions & { tools: ToolSpec[]; handle: (name: string, input: unknown) => Promise<string>; maxTurns?: number }): Promise<string> {
  const messages: Anthropic.Beta.BetaMessageParam[] = [...(opts.messages ?? [{ role: "user", content: opts.content ?? [] }])];
  const usesFallback = opts.model !== "claude-haiku-5-5";
  const maxTurns = opts.maxTurns ?? 6;
  for (let turn = 0; ; turn++) {
    const stream = claude.beta.messages.stream({
      model: opts.model,
      max_tokens: opts.maxTokens ?? 16000,
      ...(opts.system ? { system: opts.system } : {}),
      messages,
      tools: opts.tools.map(t => ({ ...t, input_schema: t.input_schema as Anthropic.Beta.BetaTool.InputSchema })),
      // On the last round Claude can't call any more, so it answers with what it has
      ...(turn >= maxTurns ? { tool_choice: { type: "none" as const } } : {}),
      output_config: { effort: opts.effort ?? "low" },
      ...(usesFallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
    });
    const message = await stream.finalMessage();
    recordUsage(opts.feature ?? "other", message.model ?? opts.model, message.usage, message.stop_reason !== "refusal" && message.stop_reason !== "max_tokens");
    if (message.stop_reason === "refusal") throw new ClaudeOutputError("Claude declined to answer that.", "refusal");
    if (message.stop_reason === "max_tokens") throw new ClaudeOutputError("The answer was too long and was cut off. Try a narrower question.", "max_tokens");

    const calls = message.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    if (message.stop_reason === "tool_use" && calls.length) {
      messages.push({ role: "assistant", content: message.content as Anthropic.Beta.BetaContentBlockParam[] });
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const c of calls) {
        let text: string, isError = false;
        try { text = await opts.handle(c.name, c.input); } catch (e) { text = `That look-up failed: ${e instanceof Error ? e.message : "unknown error"}`; isError = true; }
        results.push({ type: "tool_result", tool_use_id: c.id, content: text, ...(isError ? { is_error: true } : {}) });
      }
      messages.push({ role: "user", content: results });
      continue;
    }
    const text = message.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map(b => b.text)
      .join("")
      .trim();
    if (!text) throw new ClaudeOutputError("Claude returned an empty reply.", "empty");
    return text;
  }
}

/** A PDF as a document block (base64, no newlines). */
export function pdfBlock(base64: string): Anthropic.Beta.BetaContentBlockParam {
  return { type: "document", source: { type: "base64", media_type: "application/pdf", data: base64.replace(/\s/g, "") } };
}

// Small helpers for building JSON schemas: every property required, nulls allowed, no extras
export const nullable = (type: "string" | "number" | "integer" | "boolean", description?: string) => ({
  type: [type, "null"],
  ...(description ? { description } : {}),
});
export function objectSchema(properties: Record<string, unknown>) {
  return { type: "object", properties, required: Object.keys(properties), additionalProperties: false };
}
