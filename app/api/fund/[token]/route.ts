// The questions for the fund, opened by its link, and the answers it sends back.
import { NextResponse } from "next/server";
import { ActionError } from "@core/review/workflow";
import { recordAnswers, type FundAnswer } from "@core/review/fund-side";
import { findByLink, pageFor } from "@server/fund";
import { changeReview } from "@server/reading";
import { getStore } from "@server/store";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ token: string }> };
const gone = () => NextResponse.json({ error: "This link does not work. Ask the team that sent it for a new one." }, { status: 404 });

export async function GET(_req: Request, ctx: Ctx) {
  try {
    const store = getStore();
    const found = await findByLink(store, (await ctx.params).token);
    return found ? NextResponse.json(await pageFor(found.review, found.checklist, await store.list())) : gone();
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function POST(req: Request, ctx: Ctx) {
  try {
    const store = getStore();
    const found = await findByLink(store, (await ctx.params).token);
    if (!found) return gone();
    const before = await pageFor(found.review, found.checklist, await store.list());
    if (before.done) return NextResponse.json({ error: "The corrected file has been checked, so this link is closed." }, { status: 400 });
    const body = (await req.json()) as { name?: string; answers?: Record<string, FundAnswer> };
    const review = await changeReview(store, found.review.id, (r) =>
      recordAnswers(r, found.checklist.id, String(body.name ?? ""), body.answers ?? {}),
    );
    if (!review) return gone();
    const c = review.checklists.find((x) => x.id === found.checklist.id)!;
    return NextResponse.json(await pageFor(review, c, await store.list()));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: e instanceof ActionError ? 400 : 500 });
  }
}
