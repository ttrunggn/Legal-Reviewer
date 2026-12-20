// GET: what the app has learned from fund answers: precedents and the fund-answer eval.
import { NextResponse } from "next/server";
import { collectPrecedents, runFundEval } from "@core/learning/precedents";
import { getStore } from "@server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const reviews = await getStore().list();
    return NextResponse.json({ precedents: collectPrecedents(reviews), evaluation: runFundEval(reviews) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
