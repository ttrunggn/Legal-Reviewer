// The fund's corrected contract, sent on the same page. It is checked at once against the fund's answers. The
// AI reads it when it was asked to read the contract before it; the fund's page says so beside the file.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse, after } from "next/server";
import { detectFormat } from "@core/parse/extract";
import { correctedFile } from "@core/review/versions";
import { maxUploadMb } from "@server/ai/settings";
import { findByLink } from "@server/fund";
import { createReview } from "@server/new-review";
import { launchReading } from "@server/reading";
import { FUND_SIDE, sampleOf } from "@server/samples";
import { getStore } from "@server/store";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const no = (error: string, status = 400) => NextResponse.json({ error }, { status });
  try {
    const store = getStore();
    const found = await findByLink(store, (await ctx.params).token);
    if (!found) return no("This link does not work. Ask the team that sent it for a new one.", 404);
    const { review, checklist } = found;
    if (checklist.status !== "answered") return no("Answer every question first.");
    if (correctedFile(review, await store.list()) === "received") return no("The corrected file has been checked, so this link is closed.");
    const form = await req.formData();
    const who = String(form.get("name") ?? "").trim();
    if (!who) return no("Enter your name, so the team knows who sent the file.");
    let doc: { buffer: Buffer; name: string };
    let ai: "saved" | "live" | false = review.result.ai.status === "not-run" ? false : "live";
    const file = form.get("file");
    const side = FUND_SIDE[sampleOf(review.fileName) ?? ""];
    if (file instanceof File) {
      if (file.size > maxUploadMb() * 1024 * 1024) return no(`The file is larger than ${maxUploadMb()} MB.`);
      doc = { name: file.name, buffer: Buffer.from(await file.arrayBuffer()) };
    } else if (side && form.get("sample") === "true") {
      const name = `${side.corrected}.docx`;
      ai &&= "saved";
      doc = { name, buffer: await readFile(path.join(process.cwd(), "samples", name)) };
    } else return no("Choose the corrected contract, as a PDF or Word file.");
    const format = detectFormat(doc.name);
    if (!format) return no("Only PDF, Word (.docx) and plain text files are supported.");
    const next = await createReview(
      store,
      { ...doc, format },
      { actor: `${who} (the fund, by link)`, ai, launch: launchReading(store, after), answers: review },
    );
    // Only on an invented sample is the visitor shown the way back to the team's side.
    return NextResponse.json({ received: true, ...(side ? { reviewId: next.id } : {}) });
  } catch (e) {
    return no(`Could not read the file: ${(e as Error).message}`, 500);
  }
}
