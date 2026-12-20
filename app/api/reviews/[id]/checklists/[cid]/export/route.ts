// Downloads an approved fund checklist as an email draft (.eml), a printable page (html) or plain text.
// A draft that no one has approved cannot be exported (human approval before anything leaves).
import { getStore } from "@server/store";
import { checklistEmail, checklistHtml } from "@core/review/export";

export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ id: string; cid: string }> }) {
  const { id, cid } = await ctx.params;
  const review = await getStore().get(id);
  const c = review?.checklists.find((x) => x.id === cid);
  if (!review || !c) return new Response("Not found.", { status: 404 });
  if (c.status === "draft") return new Response("This checklist has not been approved yet.", { status: 403 });
  const format = new URL(req.url).searchParams.get("format");
  if (format === "html") return new Response(checklistHtml(review, c), { headers: { "Content-Type": "text/html; charset=utf-8" } });
  const { subject, body } = checklistEmail(review, c);
  if (format === "eml") {
    const eml = [`Subject: ${subject}`, "MIME-Version: 1.0", "Content-Type: text/plain; charset=utf-8", "X-Unsent: 1", "", body].join(
      "\r\n",
    );
    return new Response(eml, {
      headers: { "Content-Type": "message/rfc822", "Content-Disposition": `attachment; filename="fund-checklist-C${c.number}.eml"` },
    });
  }
  return new Response(`Subject: ${subject}\n\n${body}`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
