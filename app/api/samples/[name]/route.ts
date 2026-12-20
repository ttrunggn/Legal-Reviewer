// Lets people download the invented sample documents to read them in Word or a PDF viewer.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { isSample } from "@server/samples";

export const runtime = "nodejs";

export async function GET(_req: Request, ctx: { params: Promise<{ name: string }> }) {
  const { name } = await ctx.params;
  const m = name.match(/^([a-z0-9-]+)\.(docx|pdf)$/);
  if (!m || !isSample(m[1])) return new Response("Not found.", { status: 404 });
  const buf = await readFile(path.join(process.cwd(), "samples", name));
  const type = m[2] === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  return new Response(new Uint8Array(buf), { headers: { "Content-Type": type, "Content-Disposition": `attachment; filename="${name}"` } });
}
