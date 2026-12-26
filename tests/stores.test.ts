// Both stores: a change made from an old copy of a review is refused, and the AI readings can be looked
// up. Supabase is tested against a stand-in for its web address, which applies the same filters.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { beginReading, finishReading } from "@core/review/ai-reading";
import { applyAction } from "@core/review/workflow";
import type { Review } from "@core/types";
import { changeReview } from "@server/reading";
import { ConflictError, type ReviewStore } from "@server/store";
import { FileStore } from "@server/store/file";
import { SupabaseStore } from "@server/store/supabase";
import { analyzeSample, reviewOf } from "./helpers";

type Row = Record<string, unknown>;

// "data->aiJob->>key" read from a row, as Postgres does it (missing = null).
function read(row: Row, column: string): unknown {
  const [name, ...steps] = column.split(/->>?/);
  const v = steps.reduce<unknown>((o, k) => (o as Row | null | undefined)?.[k], row[name]);
  return v === undefined ? null : column.includes("->>") && v !== null ? String(v) : v;
}
function matches(row: Row, column: string, condition: string): boolean {
  const v = read(row, column);
  if (condition === "is.null") return v === null;
  if (condition === "not.is.null") return v !== null;
  const [, op, value] = /^(eq|gte)\.(.*)$/s.exec(condition) ?? [];
  if (!op) throw new Error(`Filter not known here: ${column}=${condition}`);
  return v !== null && (op === "eq" ? String(v) === value : String(v) >= value);
}
function fakeSupabase(): typeof fetch {
  const tables: Record<string, Row[]> = { reviews: [], audit_events: [] };
  return async (input, init) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    const table = tables[url.pathname.split("/").pop()!];
    const method = init?.method ?? "GET";
    const sent = init?.body ? JSON.parse(String(init.body)) : null;
    if (method === "POST") {
      table.push(...(Array.isArray(sent) ? sent : [sent]));
      return new Response(null, { status: 201 });
    }
    const filters = [...url.searchParams].filter(([k]) => !["select", "order", "columns"].includes(k));
    const rows = table.filter((r) => filters.every(([k, c]) => matches(r, k, c)));
    if (method === "PATCH") rows.forEach((r) => Object.assign(r, structuredClone(sent)));
    const columns = (url.searchParams.get("select") ?? "*").split(",").map((c) => c.trim());
    const out = rows.map((r) =>
      columns[0] === "*"
        ? r
        : Object.fromEntries(
            columns.map((c) => {
              const [, name, from] = /^(?:(\w+):)?(.+)$/.exec(c)!;
              return [name ?? from, read(r, from)];
            }),
          ),
    );
    const single = new Headers(init?.headers).get("accept")?.includes("vnd.pgrst.object");
    return new Response(JSON.stringify(single ? out[0] : out), { status: 200, headers: { "content-type": "application/json" } });
  };
}

const cwd = process.cwd();
const stores: [string, () => ReviewStore][] = [
  ["file", () => new FileStore()],
  ["Supabase", () => new SupabaseStore("http://supabase.test", "not-a-key", fakeSupabase())],
];

describe.each(stores)("%s store", (_name, make) => {
  let store: ReviewStore;
  let review: Review;
  beforeAll(async () => {
    const result = await analyzeSample("lanternfield-subscription-agreement.docx");
    process.chdir(mkdtempSync(path.join(tmpdir(), "stores-")));
    store = make();
    review = { ...reviewOf(result, "r1"), createdAt: "2026-12-01T00:00:00.000Z" };
    await store.create(review);
    await store.create({ ...review, id: "r2", createdAt: "2026-12-02T00:00:00.000Z" });
  });
  afterAll(() => process.chdir(cwd));

  it("refuses a change made from an old copy", async () => {
    const [a, b] = [(await store.get("r1"))!, (await store.get("r1"))!];
    const [x, y] = a.result.issues;
    const dismiss = (r: Review, issueId: string) => applyAction(r, "T", { type: "dismiss", issueId, note: "n" });
    const first = dismiss(a, x.id);
    await store.update(first.review, first.events);
    const second = dismiss(b, y.id);
    await expect(store.update(second.review, second.events)).rejects.toBeInstanceOf(ConflictError);
    await changeReview(store, "r1", (r) => dismiss(r, y.id));
    const saved = (await store.get("r1"))!;
    expect(Object.keys(saved.decisions).sort()).toEqual([x.id, y.id].sort());
    expect(saved.rev).toBe(2);
    expect(saved.audit.map((e) => e.action)).toEqual(["dismissed", "dismissed"]);
    expect((await store.get("r2"))!.decisions).toEqual({});
  });
  it("finds AI readings by review, by text and by day", async () => {
    expect(await store.aiReadings({ id: "r1" })).toEqual([]);
    for (const id of ["r1", "r2"]) await changeReview(store, id, (r) => beginReading(r, "T", id === "r1" ? "key-1" : "key-2", "m"));
    await changeReview(store, "r1", (r) => finishReading(r, { issues: [], info: { status: "ok", kept: 0 }, raw: [] }));
    const [row] = await store.aiReadings({ id: "r1" });
    expect(row).toMatchObject({ id: "r1", ai: { status: "ok" }, job: { key: "key-1", raw: [] } });
    expect((await store.aiReadings({ key: "key-2" })).map((r) => [r.id, r.ai.status])).toEqual([["r2", "running"]]);
    expect(await store.aiReadings({ since: "2026-01-01T00:00:00.000Z" })).toHaveLength(2);
    expect(await store.aiReadings({ since: "2999-01-01T00:00:00.000Z" })).toHaveLength(0);
    expect(await store.list()).toHaveLength(2);
  });
});
