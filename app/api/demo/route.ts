// POST: opens the sample that a fund has already answered (Kestrel Bay): the first version with its questions
// and made-up answers, and the corrected file checked against them. Gives back the corrected file's page.
import { NextResponse } from "next/server";
import { openAnsweredSample } from "@server/demo";
import { GUEST } from "@server/samples";
import { getStore } from "@server/store";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const { actor } = (await req.json()) as { actor?: string };
    return NextResponse.json(await openAnsweredSample(getStore(), actor?.trim() || GUEST));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
