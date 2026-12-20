// Local fallback store: one JSON file per review. Fine for a demo on one machine; not for production.
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { AuditEvent, Review } from "@core/types";
import type { ReviewStore } from ".";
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
    await writeFile(path.join(await this.dir(), `${safe(review.id)}.json`), JSON.stringify(review));
  }
  async update(review: Review, _events: AuditEvent[]) {
    // The audit events are already inside review.audit for this store.
    await this.create(review);
  }
}
