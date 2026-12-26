// GET: list reviews (summaries). POST: upload a file (or pick a sample), run the checks, save a review.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse, after } from "next/server";
import { detectFormat } from "@core/parse/extract";
import { getStore } from "@server/store";
import { summarize } from "@core/review/workflow";
import { GUEST, isSample } from "@server/samples";
import { createReview } from "@server/new-review";
import { launchReading } from "@server/reading";
import { maxUploadMb } from "@server/ai/settings";

export const runtime = "nodejs";
export const maxDuration = 300; // on Vercel the AI reading runs within this limit, after the answer is sent

export async function GET() {
  try {
    const reviews = await getStore().list();
    return NextResponse.json(reviews.map((r) => summarize(r, reviews)));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const sample = form.get("sample");
    const actor = String(form.get("actor") ?? "").trim() || (sample ? GUEST : "");
    if (!actor) return NextResponse.json({ error: "Enter your name first, so the team can see who added this contract." }, { status: 400 });
    // A sample opens with its saved AI result. A file of one's own goes to the AI only when the form says so.
    let ai: "saved" | "live" | false = form.get("ai") === "true" ? "live" : false;
    let buffer: Buffer;
    let name: string;
    if (typeof sample === "string" && sample) {
      if (!isSample(sample)) return NextResponse.json({ error: "Unknown sample." }, { status: 400 });
      const format = form.get("format") === "pdf" ? "pdf" : "docx";
      name = `${sample}.${format}`;
      ai = form.get("ai") === "false" ? false : "saved";
      buffer = await readFile(path.join(process.cwd(), "samples", name));
    } else {
      const file = form.get("file");
      if (!(file instanceof File)) return NextResponse.json({ error: "Choose a PDF or Word (.docx) file." }, { status: 400 });
      if (file.size > maxUploadMb() * 1024 * 1024)
        return NextResponse.json({ error: `The file is larger than ${maxUploadMb()} MB.` }, { status: 400 });
      name = file.name;
      buffer = Buffer.from(await file.arrayBuffer());
    }
    const format = detectFormat(name);
    if (!format) return NextResponse.json({ error: "Only PDF, Word (.docx) and plain text files are supported." }, { status: 400 });
    const store = getStore();
    const review = await createReview(store, { buffer, name, format }, { actor, ai, launch: launchReading(store, after) });
    return NextResponse.json({ id: review.id });
  } catch (e) {
    return NextResponse.json({ error: `Could not read the file: ${(e as Error).message}` }, { status: 500 });
  }
}
