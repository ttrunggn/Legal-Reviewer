// A stand-in for the AI providers' servers, for tests only: it speaks just enough of both APIs to send
// one structured answer as a stream. No key, no cost, and nothing leaves the machine. The answer for a
// sample document comes from samples/demo/ai-findings.json; any other document gets an empty list.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { entryFor, readEvidence, readFindings } from "@server/ai/saved";

export interface FakeModel {
  url: string;
  calls: { path: string; body: string }[];
  // "cut-off": the answer stops at the token limit, among the problems. "cut-evidence": later, in the evidence.
  // "stalls": the same, and then nothing more comes. The rest are refusals, as the providers send them.
  behave: { delayMs: number; answer: "findings" | "cut-off" | "cut-evidence" | "stalls" | keyof typeof REFUSALS };
  close(): Promise<void>;
}

// Status, type and code of the errors, from the providers' documentation (December 2026).
const REFUSALS = {
  "bad-key": [401, "invalid_request_error", "invalid_api_key"],
  "no-credit": [429, "insufficient_quota", "credit_balance_exhausted"],
  "spend-limit": [429, "insufficient_quota", "project_spend_limit_exceeded"],
  "too-many": [429, "rate_limit_error", "rate_limit_exceeded"],
  "no-model": [404, "invalid_request_error", "model_not_found"],
  "server-error": [400, "invalid_request_error", "bad_request"],
} as const;

const body = async (req: IncomingMessage) => {
  let s = "";
  for await (const chunk of req) s += chunk;
  return s;
};
const send = (res: ServerResponse, events: [string, object][], stalls: boolean) => {
  res.writeHead(200, { "content-type": "text/event-stream" });
  const sent = stalls ? events.slice(0, events.findIndex(([, data]) => "delta" in data) + 1) : events;
  sent.forEach(([event, data], n) =>
    res.write(`event: ${event}\ndata: ${JSON.stringify({ type: event, sequence_number: n, ...data })}\n\n`),
  );
  if (!stalls) res.end();
};

function anthropic(text: string, cutOff: boolean): [string, object][] {
  const message = { id: "msg_1", type: "message", role: "assistant", model: "fake-claude", content: [], stop_reason: null };
  return [
    ["message_start", { message: { ...message, stop_sequence: null, usage: { input_tokens: 1200, output_tokens: 1 } } }],
    ["content_block_start", { index: 0, content_block: { type: "text", text: "" } }],
    ["content_block_delta", { index: 0, delta: { type: "text_delta", text } }],
    ["content_block_stop", { index: 0 }],
    ["message_delta", { delta: { stop_reason: cutOff ? "max_tokens" : "end_turn", stop_sequence: null }, usage: { output_tokens: 340 } }],
    ["message_stop", {}],
  ];
}

function openai(text: string, cutOff: boolean): [string, object][] {
  const part = { type: "output_text", text, annotations: [], logprobs: [] };
  const item = { id: "msg_1", type: "message", role: "assistant", status: "completed", content: [part] };
  const base = { id: "resp_1", object: "response", created_at: 1, model: "fake-gpt", error: null, incomplete_details: null, tools: [] };
  const usage = { input_tokens: 1200, output_tokens: 340, total_tokens: 1540 };
  const at = { item_id: "msg_1", output_index: 0, content_index: 0 };
  return [
    ["response.created", { response: { ...base, status: "in_progress", output: [] } }],
    ["response.output_item.added", { output_index: 0, item: { ...item, status: "in_progress", content: [] } }],
    ["response.content_part.added", { ...at, part: { ...part, text: "" } }],
    ["response.output_text.delta", { ...at, delta: text, logprobs: [] }],
    ["response.output_text.done", { ...at, text, logprobs: [] }],
    ["response.content_part.done", { ...at, part }],
    ["response.output_item.done", { output_index: 0, item }],
    cutOff
      ? [
          "response.incomplete",
          {
            response: { ...base, status: "incomplete", incomplete_details: { reason: "max_output_tokens" }, output: [item], usage },
          },
        ]
      : ["response.completed", { response: { ...base, status: "completed", output: [item], usage } }],
  ];
}

export async function startFakeModel(port = 0): Promise<FakeModel> {
  const all = await readFindings();
  const evidence = await readEvidence();
  const calls: FakeModel["calls"] = [];
  const behave: FakeModel["behave"] = { delayMs: 0, answer: "findings" };
  const server = createServer(async (req, res) => {
    const sent = await body(req);
    // Tests in another process switch the behaviour with a request.
    if (req.url === "/behave") {
      Object.assign(behave, JSON.parse(sent));
      return res.end(JSON.stringify({ calls: calls.length }));
    }
    calls.push({ path: req.url ?? "", body: sent });
    await new Promise((r) => setTimeout(r, behave.delayMs));
    if (behave.answer in REFUSALS) {
      const [status, type, code] = REFUSALS[behave.answer as keyof typeof REFUSALS];
      // The real messages name the account; the page must not repeat them.
      const message = behave.answer === "no-credit" ? "Your credit balance is too low (org-SECRET)." : "Refused for org-SECRET.";
      res.writeHead(status, { "content-type": "application/json", "x-should-retry": "false" });
      return res.end(JSON.stringify({ type: "error", error: { type, code, message } }));
    }
    const name = /<document name=\\"([^"\\]+)\\"/.exec(sent)?.[1] ?? "";
    const text = JSON.stringify({ issues: entryFor(all, name) ?? [], readings: entryFor(evidence, name) ?? [] });
    const { answer } = behave;
    const evidenceAt = text.indexOf('"readings"');
    const stops = answer === "cut-off" ? evidenceAt / 2 : answer === "findings" ? text.length : (evidenceAt + text.length) / 2;
    const cutOff = answer !== "findings";
    const part = text.slice(0, stops);
    send(res, req.url?.includes("/responses") ? openai(part, cutOff) : anthropic(part, cutOff), answer === "stalls");
  });
  await new Promise<void>((r) => server.listen(port, "127.0.0.1", r));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    calls,
    behave,
    close: () =>
      new Promise((r) => {
        server.close(() => r());
        server.closeAllConnections();
      }),
  };
}
