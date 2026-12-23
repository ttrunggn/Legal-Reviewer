// Every human decision goes through here: add to the checklist for the fund, dismiss, approve and
// send a checklist, record the fund's answer. The rules live in src/core/review/workflow.ts; each action is logged.
import { NextResponse } from "next/server";
import { getStore } from "@server/store";
import { precedentsFor } from "@core/learning/precedents";
import { ActionError, applyAction, readiness, summarize, type ReviewAction } from "@core/review/workflow";

export const runtime = "nodejs";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const body = (await req.json()) as { actor?: string; action?: ReviewAction };
    if (!body.action) return NextResponse.json({ error: "No action given." }, { status: 400 });
    const store = getStore();
    const current = await store.get(id);
    if (!current) return NextResponse.json({ error: "Review not found." }, { status: 404 });
    const { review, events } = applyAction(current, String(body.actor ?? ""), body.action);
    await store.update(review, events);
    const all = await store.list();
    const precedents = precedentsFor(review, all);
    return NextResponse.json({ review, readiness: readiness(review), summary: summarize(review, all), precedents });
  } catch (e) {
    const status = e instanceof ActionError ? 400 : 500;
    return NextResponse.json({ error: (e as Error).message }, { status });
  }
}
