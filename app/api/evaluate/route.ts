// Scores the checks against the answer keys of the sample documents.
// ?ai=1 also runs the AI layer (costs API usage); default is rules only.
import { NextResponse } from "next/server";
import { evaluateAll } from "@server/eval/run";
import { isAiConfigured } from "@server/ai";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: Request) {
  const wantAi = new URL(req.url).searchParams.get("ai") === "1";
  try {
    const results = await evaluateAll({ ai: wantAi && isAiConfigured(), formats: ["docx", "pdf"] });
    return NextResponse.json({ results, ai: wantAi && isAiConfigured() });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
