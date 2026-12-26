// Every human decision goes through here: add to the checklist for the fund, dismiss, approve and
// send a checklist, record the fund's answer. The rules live in src/core/review/workflow.ts; each action is logged.
import { NextResponse } from "next/server";
import { ActionError, applyAction, type ReviewAction } from "@core/review/workflow";
import { reviewAnswer } from "@server/answer";
import { changeReview } from "@server/reading";
import { getStore } from "@server/store";

export const runtime = "nodejs";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const body = (await req.json()) as { actor?: string; action?: ReviewAction };
    if (!body.action) return NextResponse.json({ error: "No action given." }, { status: 400 });
    const store = getStore();
    const review = await changeReview(store, id, (r) => applyAction(r, String(body.actor ?? ""), body.action!));
    if (!review) return NextResponse.json({ error: "This contract is not here any more." }, { status: 404 });
    return NextResponse.json(await reviewAnswer(store, review));
  } catch (e) {
    const status = e instanceof ActionError ? 400 : 500;
    return NextResponse.json({ error: (e as Error).message }, { status });
  }
}
