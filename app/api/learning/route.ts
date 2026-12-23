// GET: the answers funds have given, and today's checks run again on the documents they answered.
// `checkNames` gives the plain name of each check the answers mention.
import { NextResponse } from "next/server";
import { PACKS } from "@core/checks/registry";
import { collectPrecedents, runFundEval } from "@core/learning/precedents";
import { getStore } from "@server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const checkNames: Record<string, string> = {
  AI: "AI layer",
  ...Object.fromEntries(PACKS.flatMap((p) => p.checks.map((c) => [c.id, c.name]))),
};

export async function GET() {
  try {
    const reviews = await getStore().list();
    return NextResponse.json({ precedents: collectPrecedents(reviews), evaluation: runFundEval(reviews), checkNames });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
