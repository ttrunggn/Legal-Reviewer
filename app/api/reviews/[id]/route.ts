import { NextResponse } from "next/server";
import { getStore } from "@server/store";
import { precedentsFor } from "@core/learning/precedents";
import { readiness, summarize } from "@core/review/workflow";

export const runtime = "nodejs";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const store = getStore();
    const review = await store.get(id);
    if (!review) return NextResponse.json({ error: "Review not found." }, { status: 404 });
    const all = await store.list();
    const precedents = precedentsFor(review, all);
    return NextResponse.json({ review, readiness: readiness(review), summary: summarize(review, all), precedents });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
