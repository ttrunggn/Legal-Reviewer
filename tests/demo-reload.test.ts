// Loading the closed-loop demo twice must not double the fund answers.
import { describe, expect, it } from "vitest";
import { buildDemoRound1, isDemoRound1, loadDemoRound1, openAnsweredSample } from "@server/demo";
import { summarize } from "@core/review/workflow";
import type { ReviewStore } from "@server/store";
import { runFundEval, collectPrecedents } from "@core/learning/precedents";
import type { AuditEvent, Review } from "@core/types";

// The same contract as the real stores: update() saves the state and appends the new events.
class MemoryStore implements ReviewStore {
  kind = "file" as const;
  durable = true;
  rows = new Map<string, Review>();
  appended: AuditEvent[][] = [];
  async list() {
    return [...this.rows.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  async get(id: string) {
    return this.rows.get(id) ?? null;
  }
  async create(r: Review) {
    this.rows.set(r.id, structuredClone(r));
  }
  async update(r: Review, events: AuditEvent[]) {
    this.appended.push(events);
    this.rows.set(r.id, structuredClone(r));
  }
  async aiReadings() {
    return [];
  }
}

describe("loading the demo round 1 again", async () => {
  const store = new MemoryStore();
  const first = await loadDemoRound1(store, "Tester");
  const answersAfterFirst = runFundEval(await store.list()).totals.answers;
  const second = await loadDemoRound1(store, "Tester");
  const reviews = await store.list();
  const demo = reviews[0];

  it("creates the demo the first time", () => {
    expect(first.replaced).toBe(false);
    expect(answersAfterFirst).toBe(22);
  });
  it("replaces it the second time instead of adding a copy", () => {
    expect(second).toEqual({ id: first.id, replaced: true });
    expect(reviews).toHaveLength(1);
    expect(demo.demo).toBe("closed-loop-round-1");
  });
  it("keeps the fund answers counted once", () => {
    expect(demo.checklists).toHaveLength(1);
    expect(runFundEval(reviews).totals.answers).toBe(22);
    expect(collectPrecedents(reviews)).toHaveLength(22);
  });
  it("keeps the earlier load in the audit trail and appends only new events", () => {
    const created = demo.audit.filter((e) => e.action === "review-created");
    expect(created).toHaveLength(2);
    const reloadAt = demo.audit.findIndex((e) => e.action === "demo-reloaded");
    expect(reloadAt).toBeGreaterThan(0);
    expect(store.appended).toHaveLength(1);
    expect(store.appended[0][0].action).toBe("demo-reloaded");
    expect(demo.audit.slice(reloadAt)).toEqual(store.appended[0]);
  });
  it("leaves other reviews alone", async () => {
    const other = await buildDemoRound1("Someone");
    const notDemo: Review = { ...other, id: "real-review", demo: undefined, createdAt: "2000-01-01T00:00:00.000Z" };
    notDemo.audit = [{ ...notDemo.audit[0], detail: "Uploaded kestrel-bay-subscription-booklet.docx." }];
    expect(isDemoRound1(notDemo)).toBe(false);
    await store.create(notDemo);
    await loadDemoRound1(store, "Tester");
    expect((await store.list()).map((r) => r.id).sort()).toEqual([first.id, "real-review"].sort());
  });
  it("recognises a demo saved before the marker existed", async () => {
    const legacy = await buildDemoRound1("Tester");
    delete legacy.demo;
    expect(isDemoRound1(legacy)).toBe(true);
  });
});

describe("opening the answered sample", () => {
  const counts = (r: Review) =>
    r.answers!.checks.reduce<Record<string, number>>((n, c) => ({ ...n, [c.result]: (n[c.result] ?? 0) + 1 }), {});
  it("starts with the fund's answers, whatever was opened before", async () => {
    const store = new MemoryStore();
    for (let n = 0; n < 2; n++) {
      const { id, first } = await openAnsweredSample(store, "Guest");
      const [corrected, one] = [store.rows.get(id)!, store.rows.get(first)!];
      expect(corrected.answers?.reviewId).toBe(first);
      expect(counts(corrected)).toEqual({ settled: 14, "no-change": 3, back: 5 });
      expect(summarize(one, await store.list()).newerId).toBe(id);
    }
    const all = await store.list();
    expect(all.filter(isDemoRound1)).toHaveLength(1);
    expect(runFundEval(all).totals.answers).toBe(22);
  });
});
