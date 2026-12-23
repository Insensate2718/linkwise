import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { claudeModel, hasApiKey } from "@/lib/config";
import { DOCTOR_SYSTEM_PROMPT, doctorUserMessage } from "@/lib/doctor/prompt";
import { DOCTOR_TOOLS, ToolInputError, runDoctorTool } from "@/lib/doctor/tools";
import { LinkInputsSchema } from "@/lib/linkbudget";
import { rateLimit } from "@/lib/rateLimit";
import type { DoctorEvent } from "@/lib/doctor/events";

/** A diagnosis is a few tool rounds plus one answer; give the platform room for it. */
export const maxDuration = 60;

const MAX_BODY_BYTES = 4096;
const MAX_TOOL_ROUNDS = 6;
const RATE_LIMIT = { limit: 10, windowMs: 10 * 60 * 1000 };

const BodySchema = z
  .object({
    inputs: LinkInputsSchema,
    question: z.string().max(500).optional(),
  })
  .strict();

function json(status: number, message: string, headers: Record<string, string> = {}) {
  return Response.json({ error: message }, { status, headers });
}

function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  return fwd?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}

export async function POST(req: Request) {
  if (!hasApiKey()) return json(503, "Link Doctor is not configured.");

  const raw = await req.text();
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) return json(413, "Request too large.");

  let body: z.infer<typeof BodySchema>;
  try {
    const parsed = BodySchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return json(400, "Some inputs are invalid. Fix the highlighted fields and try again.");
    body = parsed.data;
  } catch {
    return json(400, "Request body must be JSON.");
  }

  const limited = rateLimit(`doctor:${clientIp(req)}`, RATE_LIMIT.limit, RATE_LIMIT.windowMs);
  if (!limited.ok) {
    return json(
      429,
      `The Link Doctor is limited to ${RATE_LIMIT.limit} diagnoses per 10 minutes. Try again in about ${Math.ceil(limited.retryAfterSec / 60)} min.`,
      { "Retry-After": String(limited.retryAfterSec) },
    );
  }

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const enc = new TextEncoder();
      const send = (e: DoctorEvent) => {
        try {
          controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
        } catch {
          // Client went away; the abort signal stops the loop.
        }
      };
      try {
        await runDiagnosis(body.inputs, body.question, send, req.signal);
      } catch (err) {
        send({ type: "error", message: friendlyError(err) });
        logError(err);
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

async function runDiagnosis(
  userInputs: z.infer<typeof LinkInputsSchema>,
  question: string | undefined,
  send: (e: DoctorEvent) => void,
  signal: AbortSignal,
) {
  const client = new Anthropic();
  const model = claudeModel();
  const toolCounts: Record<string, number> = {};
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    { role: "user", content: doctorUserMessage(JSON.stringify(userInputs), question) },
  ];
  const tools: Anthropic.Beta.BetaToolUnion[] = DOCTOR_TOOLS.map((t) => ({ ...t, eager_input_streaming: true }));

  let parseRetries = 0;
  let earlierText = false;
  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const lastRound = round === MAX_TOOL_ROUNDS;
    let sentText = false;
    const stream = client.beta.messages.stream(
      {
        model,
        max_tokens: 16000,
        system: DOCTOR_SYSTEM_PROMPT,
        tools,
        // After the last allowed tool round, Claude must answer with what it has.
        ...(lastRound ? { tool_choice: { type: "none" as const } } : {}),
        messages,
        output_config: { effort: "medium" },
        // Refusal fallback: if the model declines, the API reroutes to a suitable model.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      },
      { signal },
    );
    stream.on("text", (delta) => {
      // Text from separate rounds (before and after tool calls) gets a paragraph break.
      const sep = !sentText && earlierText ? "\n\n" : "";
      sentText = true;
      earlierText = true;
      send({ type: "text", text: sep + delta });
    });
    let message: Anthropic.Beta.BetaMessage;
    try {
      message = await stream.finalMessage();
      parseRetries = 0;
    } catch (err) {
      // With eager input streaming, an unparseable tool input (or a dropped connection)
      // rejects without an APIError. Re-issue the turn once if nothing was shown yet.
      if (err instanceof Anthropic.APIError || sentText || parseRetries++ >= 1) throw err;
      round--;
      continue;
    }

    if (message.stop_reason === "refusal") {
      send({ type: "error", message: "The Link Doctor could not answer this one. Try rephrasing your question." });
      break;
    }
    const toolUses = message.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    if (message.stop_reason !== "tool_use" || toolUses.length === 0) {
      if (message.stop_reason === "max_tokens") send({ type: "text", text: "\n\n(Answer cut short.)" });
      break;
    }

    messages.push({ role: "assistant", content: message.content });
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = toolUses.map((tu) => {
      toolCounts[tu.name] = (toolCounts[tu.name] ?? 0) + 1;
      send({ type: "tool", name: tu.name, input: tu.input });
      try {
        const out = runDoctorTool(tu.name, tu.input, userInputs);
        return { type: "tool_result", tool_use_id: tu.id, content: JSON.stringify(out) };
      } catch (e) {
        if (!(e instanceof ToolInputError)) throw e;
        return { type: "tool_result", tool_use_id: tu.id, is_error: true, content: `Invalid input: ${e.message}` };
      }
    });
    messages.push({ role: "user", content: results });
  }

  send({ type: "done", toolCounts, model });
}

function friendlyError(err: unknown): string {
  if (err instanceof Anthropic.RateLimitError) return "Claude is busy right now. Please try again in a minute.";
  if (err instanceof Anthropic.AuthenticationError) return "Link Doctor is not configured correctly.";
  if (err instanceof Anthropic.APIUserAbortError) return "Cancelled.";
  if (err instanceof Anthropic.APIError) return "The Link Doctor hit an error. Please try again.";
  return "Something went wrong while diagnosing. Please try again.";
}

/** Log status and type only: never request bodies, headers or keys. */
function logError(err: unknown) {
  if (err instanceof Anthropic.APIError) console.error("[doctor] API error", err.status, err.name);
  else console.error("[doctor] error", err instanceof Error ? err.name + ": " + err.message : "unknown");
}
