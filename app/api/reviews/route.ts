// GET: list reviews (summaries). POST: upload a file (or pick a sample), run the checks, save a review.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { analyze } from "@server/analyze";
import { detectFormat } from "@core/parse/extract";
import { getStore } from "@server/store";
import { summarize } from "@core/review/workflow";
import { isSample } from "@server/samples";
import { newReview } from "@core/review/migrate";

export const runtime = "nodejs";
export const maxDuration = 300; // the AI layer can take a while on long documents

const MAX_BYTES = 15 * 1024 * 1024;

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
    const actor = String(form.get("actor") ?? "").trim();
    if (!actor) return NextResponse.json({ error: "Enter your name first; every review records who started it." }, { status: 400 });
    const useAi = form.get("ai") === "true";
    let buffer: Buffer;
    let name: string;
    const sample = form.get("sample");
    if (typeof sample === "string" && sample) {
      if (!isSample(sample)) return NextResponse.json({ error: "Unknown sample." }, { status: 400 });
      const format = form.get("format") === "pdf" ? "pdf" : "docx";
      name = `${sample}.${format}`;
      buffer = await readFile(path.join(process.cwd(), "samples", name));
    } else {
      const file = form.get("file");
      if (!(file instanceof File)) return NextResponse.json({ error: "Choose a PDF or Word (.docx) file." }, { status: 400 });
      if (file.size > MAX_BYTES) return NextResponse.json({ error: "The file is larger than 15 MB." }, { status: 400 });
      name = file.name;
      buffer = Buffer.from(await file.arrayBuffer());
    }
    const format = detectFormat(name);
    if (!format) return NextResponse.json({ error: "Only PDF, Word (.docx) and plain text files are supported." }, { status: 400 });
    const result = await analyze(buffer, name, format, { ai: useAi });
    const review = newReview(
      result,
      name,
      actor,
      `Uploaded ${name}. ${result.issues.length} finding(s) from checks: ${result.checkPacks.join(", ")}. AI layer: ${result.ai.status}${result.ai.source === "file" ? " (findings file, not a live model)" : ""}${result.ai.status === "ok" ? ` (${result.ai.kept} kept, ${result.ai.needsReview ?? 0} need human review because a quote was not found)` : ""}.`,
    );
    await getStore().create(review);
    return NextResponse.json({ id: review.id });
  } catch (e) {
    return NextResponse.json({ error: `Could not read the document: ${(e as Error).message}` }, { status: 500 });
  }
}
