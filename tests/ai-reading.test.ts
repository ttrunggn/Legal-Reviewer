// The AI reading with a live model, against a stand-in server (tests/fake-model.ts): no key, no cost.
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { closeStaleReading, READING_LIMIT_MS, START_LIMIT_MS } from "@core/review/ai-reading";
import { nextStep } from "@core/review/present";
import { applyAction, readiness, summarize } from "@core/review/workflow";
import type { AuditEvent, Review } from "@core/types";
import { aiLimits } from "@server/ai/settings";
import { createReview } from "@server/new-review";
import { changeReview, launchReading, readingsToday, requestReading, runReading } from "@server/reading";
import { ConflictError, type AiReadingFilter, type ReviewStore } from "@server/store";
import { startFakeModel, type FakeModel } from "./fake-model";
import { sample, readAll } from "./helpers";

class MemoryStore implements ReviewStore {
  kind = "file" as const;
  durable = true;
  rows = new Map<string, Review>();
  async list() {
    return [...this.rows.values()].map((r) => closeStaleReading(structuredClone(r)));
  }
  async get(id: string) {
    const r = this.rows.get(id);
    return r ? closeStaleReading(structuredClone(r)) : null;
  }
  async create(r: Review) {
    this.rows.set(r.id, structuredClone(r));
  }
  async update(r: Review, _events: AuditEvent[]) {
    if (this.rows.get(r.id)?.rev !== r.rev) throw new ConflictError();
    this.rows.set(r.id, structuredClone({ ...r, rev: (r.rev ?? 0) + 1 }));
  }
  async aiReadings(f: AiReadingFilter) {
    return (await this.list())
      .filter((r) => r.aiJob && ("id" in f ? r.id === f.id : "key" in f ? r.aiJob.key === f.key : r.aiJob.lastAt >= f.since))
      .map((r) => ({ id: r.id, ai: r.result.ai, job: r.aiJob! }));
  }
}

const LANTERN = "lanternfield-subscription-agreement.docx";
const KESTREL = "kestrel-bay-subscription-booklet.docx";
const ENV = [
  "AI_PROVIDER",
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_BASE_URL",
  "OPENAI_API_KEY",
  "OPENAI_BASE_URL",
  "AI_DAILY_RUNS",
  "AI_MAX_CHARS",
  "AI_TIMEOUT_MS",
];
const before = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));

let model: FakeModel;
let store: MemoryStore;
let waiting: string[];
const later = async (id: string) => void waiting.push(id); // the background job, started by hand below
const start = (name = LANTERN) =>
  createReview(store, { buffer: sample(name), name, format: "docx" }, { actor: "Tester", ai: "live", launch: later });
const finish = async () => {
  for (const id of waiting.splice(0)) await runReading(store, id);
};
const get = async (id: string) => (await store.get(id))!;
const ai = (r: Review) => r.result.issues.filter((i) => i.layer === "ai");

beforeAll(async () => {
  model = await startFakeModel();
});
afterAll(async () => {
  await model.close();
  for (const k of ENV)
    if (before[k] === undefined) delete process.env[k];
    else process.env[k] = before[k];
});
beforeEach(() => {
  store = new MemoryStore();
  waiting = [];
  model.calls.length = 0;
  Object.assign(model.behave, { delayMs: 0, answer: "findings" });
  Object.assign(process.env, {
    AI_PROVIDER: "anthropic",
    ANTHROPIC_API_KEY: "not-a-key",
    ANTHROPIC_BASE_URL: model.url,
    OPENAI_API_KEY: "not-a-key",
    OPENAI_BASE_URL: `${model.url}/v1`,
  });
  delete process.env.AI_DAILY_RUNS;
  delete process.env.AI_MAX_CHARS;
  delete process.env.AI_TIMEOUT_MS;
});

describe.each(["anthropic", "openai"])("a reading with %s", (provider) => {
  beforeEach(() => {
    process.env.AI_PROVIDER = provider;
  });
  it("opens with the rule findings and adds the AI findings when they arrive", async () => {
    const { id } = await start();
    const first = await get(id);
    expect(first.result.ai.status).toBe("running");
    expect(first.result.issues.length).toBeGreaterThan(10);
    expect(ai(first)).toHaveLength(0);
    expect(model.calls).toHaveLength(0);
    await finish();
    const done = await get(id);
    expect(done.result.ai).toMatchObject({ status: "ok", source: "model", kept: 3, needsReview: 1, tokens: { input: 1200, output: 340 } });
    expect(done.result.ai.model).toMatch(/^fake-/);
    expect(ai(done)).toHaveLength(3);
    expect(done.audit.map((e) => e.action)).toEqual(["review-created", "ai-reading-requested", "ai-reading-finished"]);
    expect(done.result.ai.message ?? "").not.toMatch(/file/);
  });
  it.each([
    ["bad-key", /did not accept the key/],
    ["no-credit", /no credit left/],
    ["too-many", /too many requests/],
    ["no-model", /cannot use the model/],
    ["server-error", /answered with an error/],
    ["cut-off", /cut off|could not be read/],
  ] as const)("shows a failed reading as not read, in plain words (%s)", async (answer, why) => {
    model.behave.answer = answer;
    const { id } = await start();
    await finish();
    const r = await get(id);
    expect(r.result.ai.status).toBe("error");
    expect(r.result.ai.message).toMatch(why);
    expect(summarize(r).aiUnread).toBe("not-read");
    expect(r.audit.at(-1)!.action).toBe("ai-reading-failed");
    expect(JSON.stringify(r)).not.toMatch(/SECRET/); // what the provider says about the account stays in the log
  });
  it.each(["cut-evidence", "stalls"] as const)("keeps the whole list of problems when the evidence is cut short (%s)", async (answer) => {
    model.behave.answer = answer;
    if (answer === "stalls") process.env.AI_TIMEOUT_MS = "400";
    const { id } = await start();
    await finish();
    const r = await get(id);
    expect(r.result.ai).toMatchObject({ status: "ok", kept: 3, partial: /its evidence is not/ });
    expect(r.result.readings!.length).toBeGreaterThan(5);
    expect(r.result.readings!.length).toBeLessThan(36);
    const again = await get((await start()).id);
    expect(again.result.ai).toMatchObject({ status: "ok", partial: /its evidence is not/ }); // not paid for twice, and still said
  });
  it("says so when the time is up before anything useful came", async () => {
    process.env.AI_TIMEOUT_MS = "200";
    model.behave.delayMs = 1000;
    const { id } = await start();
    await finish();
    expect((await get(id)).result.ai).toMatchObject({ status: "error", message: /did not finish within/ });
  });
});

describe("who reads a file that somebody adds", () => {
  it.each([
    [{ OPENAI_API_KEY: "own" }, "openai"],
    [{ OPENAI_API_KEY: "own", AI_PROVIDER: "file" }, "openai"], // what the live site has set today
    [{ ANTHROPIC_API_KEY: "own" }, "anthropic"],
    [{ OPENAI_API_KEY: "own", ANTHROPIC_API_KEY: "own" }, "openai"],
    [{ OPENAI_API_KEY: "own", ANTHROPIC_API_KEY: "own", AI_PROVIDER: "anthropic" }, "anthropic"],
  ])("with %j it is %s", async (env, who) => {
    for (const k of ["AI_PROVIDER", "OPENAI_API_KEY", "ANTHROPIC_API_KEY"]) delete process.env[k];
    Object.assign(process.env, env);
    const { aiProvider, isAiLive } = await import("@server/ai");
    expect([aiProvider().id, isAiLive()]).toEqual([who, true]);
  });
  it("asks OpenAI for the documented request, and not to keep the text", async () => {
    process.env.AI_PROVIDER = "openai";
    await start();
    await finish();
    const [call] = model.calls;
    expect(call.path).toBe("/v1/responses");
    expect(JSON.parse(call.body)).toMatchObject({
      model: "gpt-6.2-sol",
      store: false,
      stream: true,
      max_output_tokens: 64_000,
      text: { format: { type: "json_schema", strict: true } },
    });
  });
  it("is nobody without a key, and the review does not look clean", async () => {
    for (const k of ["OPENAI_API_KEY", "ANTHROPIC_API_KEY"]) delete process.env[k];
    const { id } = await start();
    const r = await get(id);
    expect(r.result.ai).toMatchObject({ status: "skipped-no-key", message: /No AI key is set/ });
    expect(summarize(r).aiUnread).toBe("not-read");
    expect(waiting).toHaveLength(0);
    // Once a key is set, the same contract can be read.
    process.env.ANTHROPIC_API_KEY = "own";
    await requestReading(store, id, "Tester", later);
    await finish();
    expect((await get(id)).result.ai.status).toBe("ok");
  });
});

describe("a document the AI has not read", () => {
  // Every finding decided: with rules only, this document would be ready.
  const decided = async (id: string) =>
    changeReview(store, id, (r) => {
      let review = r;
      const events: AuditEvent[] = [];
      for (const i of r.result.issues) {
        const step = applyAction(review, "Tester", { type: "dismiss", issueId: i.id, note: "Test." });
        review = step.review;
        events.push(...step.events);
      }
      return { review, events };
    });

  it("is never ready while the AI is reading, or after it failed", async () => {
    model.behave.answer = "server-error";
    const { id } = await start();
    await decided(id);
    expect(readiness(await get(id))).toBe("unread");
    await finish();
    const failed = await get(id);
    expect(readiness(failed)).toBe("unread");
    expect(nextStep(summarize(readAll(failed))).label).toBe("Decide on the AI reading");
    expect(() => readAll(failed, true)).toThrow(/AI has not read/);
  });
  it("can go on without the AI only with a reason, which is recorded", async () => {
    model.behave.answer = "server-error";
    const { id } = await start();
    await decided(id);
    expect(() => applyAction(structuredClone(store.rows.get(id)!), "Tester", { type: "go-on-without-ai", note: "x" })).toThrow();
    await finish();
    const r = await get(id);
    expect(() => applyAction(r, "Tester", { type: "go-on-without-ai", note: " " })).toThrow(/why/);
    const after = applyAction(r, "Tester", { type: "go-on-without-ai", note: "Counsel read it." }).review;
    expect(readiness(after)).toBe("to-sign"); // people still have to read it
    expect(readiness(readAll(after, true))).toBe("ready");
    expect(after.audit.at(-1)!.detail).toMatch(/Counsel read it/);
  });
  it("shows as failed when the job died", async () => {
    const { id } = await start();
    const r = await get(id);
    const asked = Date.parse(r.result.ai.requestedAt!);
    expect(closeStaleReading(r, asked + START_LIMIT_MS - 1000).result.ai.status).toBe("running");
    expect(closeStaleReading(r, asked + START_LIMIT_MS + 1000).result.ai).toMatchObject({ status: "error", message: /did not start/ });
    const taken = structuredClone(r);
    taken.result.ai.startedAt = r.result.ai.requestedAt;
    expect(closeStaleReading(taken, asked + READING_LIMIT_MS - 1000).result.ai.status).toBe("running");
    expect(closeStaleReading(taken, asked + READING_LIMIT_MS + 1000).result.ai).toMatchObject({ status: "error", message: /stopped/ });
  });
  it("says so when the job could not be started", async () => {
    const launch = () => Promise.reject(new Error("no job"));
    const r = await createReview(store, { buffer: sample(LANTERN), name: LANTERN, format: "docx" }, { actor: "T", ai: "live", launch });
    expect((await get(r.id)).result.ai).toMatchObject({ status: "error", message: /could not be started/ });
  });
});

describe("spending", () => {
  it("does not pay twice for the same text", async () => {
    const a = await start();
    await finish();
    const b = await start();
    expect(waiting).toHaveLength(0);
    const r = await get(b.id);
    expect(r.result.ai).toMatchObject({ status: "ok", kept: 3, reusedFrom: { reviewId: a.id } });
    expect(ai(r)).toHaveLength(3);
    expect(r.result.readings).toEqual((await get(a.id)).result.readings);
    expect(r.result.readings!.length).toBeGreaterThan(20);
    expect(r.audit.at(-1)!.action).toBe("ai-reading-reused");
    const c = await start();
    expect((await get(c.id)).result.ai.reusedFrom!.reviewId).toBe(a.id);
    expect(model.calls).toHaveLength(1);
    expect(await readingsToday(store)).toBe(1);
  });
  it("does not read a text that is being read in another review, and offers that reading later", async () => {
    const a = await start();
    const b = await start();
    expect(waiting).toEqual([a.id]);
    expect((await get(b.id)).result.ai).toMatchObject({ status: "skipped-same", sameAs: a.id });
    await finish();
    await requestReading(store, b.id, "Tester", later);
    expect((await get(b.id)).result.ai.status).toBe("ok");
    expect(model.calls).toHaveLength(1);
  });
  it("allows 3 readings a day unless the owner sets another number", () => {
    expect(aiLimits().dailyRuns).toBe(3);
    process.env.AI_DAILY_RUNS = "5";
    expect(aiLimits().dailyRuns).toBe(5);
  });
  it("stops at the daily limit, keeps the rule findings and says so", async () => {
    process.env.AI_DAILY_RUNS = "1";
    await start(LANTERN);
    const { id } = await start(KESTREL);
    expect(waiting).toHaveLength(1);
    const r = await get(id);
    expect(r.result.ai).toMatchObject({ status: "skipped-limit", message: /Today's 1 AI readings are used up/ });
    expect(r.result.issues.length).toBeGreaterThan(5);
    expect(readiness(r)).toBe("blocked");
    expect(await readingsToday(store)).toBe(1);
    await finish();
    const again = await start(LANTERN);
    expect((await get(again.id)).result.ai.status).toBe("ok"); // a text already read stays free
  });
  it("never goes over the limit when several requests come at once", async () => {
    process.env.AI_DAILY_RUNS = "2";
    const texts = ["one", "two", "three", "four", "five"].map((w) => Buffer.from(`Section 1.1 The ${w} Subscriber shall pay. `.repeat(4)));
    await Promise.all(
      texts.map((buffer, n) => createReview(store, { buffer, name: `${n}.txt`, format: "txt" }, { actor: "T", ai: "live", launch: later })),
    );
    expect(waiting.length).toBeLessThanOrEqual(2);
  });
  it("counts a second try, and a limit of 0 switches the AI off", async () => {
    model.behave.answer = "server-error";
    const { id } = await start();
    await finish();
    await requestReading(store, id, "Tester", later);
    await finish();
    expect(await readingsToday(store)).toBe(2);
    process.env.AI_DAILY_RUNS = "0";
    await requestReading(store, id, "Tester", later);
    expect(waiting).toHaveLength(0);
    expect((await get(id)).result.ai.status).toBe("skipped-limit");
  });
  it("does not read part of a document that is too long", async () => {
    process.env.AI_MAX_CHARS = "5000";
    const { id } = await start();
    expect(waiting).toHaveLength(0);
    expect((await get(id)).result.ai).toMatchObject({ status: "skipped-size", message: /reads up to 5,000/ });
    expect(await readingsToday(store)).toBe(0);
  });
  it("calls the model once when the job is started twice", async () => {
    const { id } = await start();
    await Promise.all([runReading(store, id), runReading(store, id)]);
    await runReading(store, id);
    expect(model.calls).toHaveLength(1);
    expect((await get(id)).result.ai.status).toBe("ok");
  });
  it("never uses the key and address that Netlify fills in by itself", async () => {
    const { ownKey, ownAddress } = await import("@server/ai/settings");
    process.env.ANTHROPIC_BASE_URL = "https://example.netlify.app/.netlify/ai";
    expect(ownKey("ANTHROPIC")).toBeUndefined();
    process.env.NETLIFY_AI_GATEWAY_KEY = "gateway";
    process.env.ANTHROPIC_API_KEY = "gateway";
    expect(ownKey("ANTHROPIC")).toBeUndefined();
    process.env.ANTHROPIC_API_KEY = "the-owners";
    expect(ownKey("ANTHROPIC")).toBe("the-owners");
    expect(ownAddress("ANTHROPIC")).toBeNull();
    delete process.env.NETLIFY_AI_GATEWAY_KEY;
  });
});

describe("starting the background job", () => {
  it("runs in the same process on an ordinary server", async () => {
    const jobs: (() => Promise<void>)[] = [];
    const { id } = await createReview(
      store,
      { buffer: sample(LANTERN), name: LANTERN, format: "docx" },
      { actor: "T", ai: "live", launch: launchReading(store, (job) => jobs.push(job)) },
    );
    expect(model.calls).toHaveLength(0);
    await jobs[0]();
    expect((await get(id)).result.ai.status).toBe("ok");
  });
  it("calls the background function on Netlify, and notices when that is refused", async () => {
    const asked: string[] = [];
    let answer = 202;
    const site = createServer((req, res) => {
      asked.push(`${req.method} ${req.url}`);
      res.writeHead(answer).end();
    });
    await new Promise<void>((r) => site.listen(0, "127.0.0.1", r));
    process.env.SITE_ID = "test";
    process.env.URL = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
    const launch = launchReading(store, () => {
      throw new Error("not on Netlify");
    });
    await launch("some-id");
    expect(asked).toEqual(["POST /.netlify/functions/ai-reading-background"]);
    answer = 404;
    await expect(launch("some-id")).rejects.toThrow(/404/);
    delete process.env.SITE_ID;
    delete process.env.URL;
    await new Promise((r) => site.close(r));
  });
});

describe("a decision made while the AI is reading", () => {
  it("is kept", async () => {
    model.behave.delayMs = 60;
    const { id } = await start();
    const target = (await get(id)).result.issues[0];
    const job = finish();
    await new Promise((r) => setTimeout(r, 25));
    await changeReview(store, id, (r) => applyAction(r, "Tester", { type: "dismiss", issueId: target.id, note: "Not an issue." }));
    await job;
    const r = await get(id);
    expect(r.decisions[target.id].status).toBe("dismissed");
    expect(ai(r)).toHaveLength(3);
    expect(r.audit.map((e) => e.action)).toContain("dismissed");
    expect(r.audit.at(-1)!.action).toBe("ai-reading-finished");
  });
});
