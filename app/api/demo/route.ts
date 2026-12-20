// POST: create the demo round 1 (Kestrel Bay booklet, checklist sent, fund answers recorded).
import { NextResponse } from "next/server";
import { buildDemoRound1 } from "@server/demo";
import { getStore } from "@server/store";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const { actor } = (await req.json()) as { actor?: string };
    if (!actor?.trim())
      return NextResponse.json({ error: "Enter your name first; every decision is recorded with who made it." }, { status: 400 });
    const review = await buildDemoRound1(actor.trim());
    await getStore().create(review);
    return NextResponse.json({ id: review.id });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
