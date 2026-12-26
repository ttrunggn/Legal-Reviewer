// The AI reading of one review. GET: where it stands (small, so the page can ask often while it waits).
// POST: ask again after it failed or was not allowed to run.
import { NextResponse, after } from "next/server";
import { isAiLive } from "@server/ai";
import { reviewAnswer } from "@server/answer";
import { launchReading, requestReading } from "@server/reading";
import { getStore } from "@server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  try {
    const [row] = await getStore().aiReadings({ id });
    return NextResponse.json({ status: row?.ai.status ?? "not-run" });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function POST(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  try {
    const { actor } = (await req.json()) as { actor?: string };
    if (!actor?.trim()) return NextResponse.json({ error: "Enter your name first; it is recorded who asked the AI." }, { status: 400 });
    if (!isAiLive())
      return NextResponse.json({ error: "No AI key is set on this site yet, so the AI cannot read this contract." }, { status: 400 });
    const store = getStore();
    const current = await store.get(id);
    if (!current) return NextResponse.json({ error: "This contract is not here any more." }, { status: 404 });
    // The choice made at the upload stands: a document uploaded without the AI cannot be sent to it later
    // by someone else who has the link.
    if (current.result.ai.status === "not-run")
      return NextResponse.json(
        { error: "Somebody chose to go on without the AI for this contract. To have the AI read it, add the file again." },
        { status: 400 },
      );
    const review = await requestReading(store, id, actor.trim(), launchReading(store, after));
    if (!review) return NextResponse.json({ error: "This contract is not here any more." }, { status: 404 });
    return NextResponse.json(await reviewAnswer(store, review));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
