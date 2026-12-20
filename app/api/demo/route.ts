// POST: load the demo round 1 (Kestrel Bay booklet, checklist sent, fund answers recorded).
// Loading it again replaces the earlier demo round 1 instead of adding a second copy.
import { NextResponse } from "next/server";
import { loadDemoRound1 } from "@server/demo";
import { getStore } from "@server/store";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const { actor } = (await req.json()) as { actor?: string };
    if (!actor?.trim())
      return NextResponse.json({ error: "Enter your name first; every decision is recorded with who made it." }, { status: 400 });
    return NextResponse.json(await loadDemoRound1(getStore(), actor.trim()));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
