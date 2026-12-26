import { NextResponse } from "next/server";
import { reviewAnswer } from "@server/answer";
import { getStore } from "@server/store";

export const runtime = "nodejs";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const store = getStore();
    const review = await store.get(id);
    if (!review) return NextResponse.json({ error: "This contract is not here any more." }, { status: 404 });
    return NextResponse.json(await reviewAnswer(store, review));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
