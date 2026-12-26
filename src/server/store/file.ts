// Local fallback store: one JSON file per review. Fine for a demo on one machine; not for production.
import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { AuditEvent, Review } from "@core/types";
import { ConflictError, type AiReadingFilter, type ReviewStore } from ".";
import { migrateReview } from "@core/review/migrate";

const serverless = !!(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const DIR = serverless ? "/tmp/legal-reviewer" : path.join(process.cwd(), ".data", "reviews");
const safe = (id: string) => id.replace(/[^a-zA-Z0-9-]/g, "");

export class FileStore implements ReviewStore {
  kind = "file" as const;
  durable = !serverless;
  private async dir() {
    await mkdir(DIR, { recursive: true });
    return DIR;
  }
  async list() {
    const dir = await this.dir();
    const files = (await readdir(dir)).filter((f) => f.endsWith(".json"));
    const out: Review[] = [];
    for (const f of files) out.push(migrateReview(JSON.parse(await readFile(path.join(dir, f), "utf8"))));
    return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  async get(id: string) {
    try {
      return migrateReview(JSON.parse(await readFile(path.join(await this.dir(), `${safe(id)}.json`), "utf8")));
    } catch {
      return null;
    }
  }
  async create(review: Review) {
    // Written beside the old file and then moved over it, so nobody reads half a review.
    const file = path.join(await this.dir(), `${safe(review.id)}.json`);
    await writeFile(`${file}.new`, JSON.stringify(review));
    await rename(`${file}.new`, file);
  }
  async update(review: Review, _events: AuditEvent[]) {
    if ((await this.get(review.id))?.rev !== review.rev) throw new ConflictError();
    // The audit events are already inside review.audit for this store.
    await this.create({ ...review, rev: (review.rev ?? 0) + 1 });
  }
  async aiReadings(filter: AiReadingFilter) {
    const all = "id" in filter ? [await this.get(filter.id)] : await this.list();
    return all
      .filter((r) => r?.aiJob && ("key" in filter ? r.aiJob.key === filter.key : !("since" in filter) || r.aiJob.lastAt >= filter.since))
      .map((r) => ({ id: r!.id, ai: r!.result.ai, job: r!.aiJob! }));
  }
}
