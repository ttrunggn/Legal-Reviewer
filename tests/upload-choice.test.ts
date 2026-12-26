// What reaches an AI provider: a file somebody adds, unless that person leaves the AI out, and never a sample.
// Runs the app's own routes against the stand-in AI server.
import { mkdtempSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { startFakeModel, type FakeModel } from "./fake-model";
import { sample } from "./helpers";

// Next's `after` only works inside a running server; here the job runs at once.
const jobs: Promise<void>[] = [];
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (job: () => Promise<void>) => void jobs.push(job()),
}));

describe("what is sent to the AI", () => {
  const cwd = process.cwd();
  const name = "lanternfield-subscription-agreement.docx";
  const bytes = new Uint8Array(sample(name));
  let model: FakeModel;
  let routes: { create: typeof import("../app/api/reviews/route"); ai: typeof import("../app/api/reviews/[id]/ai/route") };
  let status: (id: string) => Promise<string>;

  beforeAll(async () => {
    model = await startFakeModel();
    process.chdir(mkdtempSync(path.join(tmpdir(), "upload-")));
    symlinkSync(path.join(cwd, "samples"), "samples");
    Object.assign(process.env, { AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "not-a-key", ANTHROPIC_BASE_URL: model.url });
    routes = { create: await import("../app/api/reviews/route"), ai: await import("../app/api/reviews/[id]/ai/route") };
    const { getStore } = await import("@server/store");
    status = async (id) => (await getStore().get(id))!.result.ai.status;
  });
  afterAll(async () => {
    process.chdir(cwd);
    for (const k of ["AI_PROVIDER", "ANTHROPIC_API_KEY", "ANTHROPIC_BASE_URL"]) delete process.env[k];
    await model.close();
  });

  const upload = async (ai?: string) => {
    const form = new FormData();
    form.set("actor", "Tester");
    form.set("file", new File([bytes], name));
    if (ai !== undefined) form.set("ai", ai);
    const res = await routes.create.POST(new Request("http://app.test/api/reviews", { method: "POST", body: form }));
    await Promise.all(jobs);
    return ((await res.json()) as { id: string }).id;
  };
  const ask = async (id: string) => {
    const req = new Request("http://app.test/", { method: "POST", body: JSON.stringify({ actor: "Someone else" }) });
    return routes.ai.POST(req, { params: Promise.resolve({ id }) });
  };

  it.each([undefined, "", "false", "1", "yes"])("is not sent when the choice is %j", async (ai) => {
    expect(await status(await upload(ai))).toBe("not-run");
    expect(model.calls).toHaveLength(0);
  });
  it("cannot be sent afterwards by someone else with the link", async () => {
    const id = await upload();
    const res = await ask(id);
    expect(res.status).toBe(400);
    expect(await status(id)).toBe("not-run");
    expect(model.calls).toHaveLength(0);
  });
  it("is nothing when the file has next to no text: it is refused, not called clean", async () => {
    const form = new FormData();
    form.set("actor", "Tester");
    form.set("ai", "true");
    form.set("file", new File(["Page 1"], "scan.txt"));
    const res = await routes.create.POST(new Request("http://app.test/api/reviews", { method: "POST", body: form }));
    expect(((await res.json()) as { error: string }).error).toMatch(/almost no text/);
    expect(model.calls).toHaveLength(0);
  });
  it("is not sent when it is a sample: that opens with its saved result", async () => {
    const form = new FormData();
    form.set("actor", "Tester");
    form.set("sample", "lanternfield-subscription-agreement");
    const res = await routes.create.POST(new Request("http://app.test/api/reviews", { method: "POST", body: form }));
    expect(await status(((await res.json()) as { id: string }).id)).toBe("ok");
    expect(model.calls).toHaveLength(0);
  });
  it("is sent when the person who adds it wants the AI", async () => {
    expect(await status(await upload("true"))).toBe("ok");
    expect(model.calls).toHaveLength(1);
  });
  it("is marked as not read when there is no key", async () => {
    model.calls.length = 0;
    delete process.env.ANTHROPIC_API_KEY;
    expect(await status(await upload("true"))).toBe("skipped-no-key");
    expect(model.calls).toHaveLength(0);
    process.env.ANTHROPIC_API_KEY = "not-a-key";
  });
});
