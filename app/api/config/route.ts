// Tells the pages what is switched on, without revealing any key.
import { NextResponse } from "next/server";
import { aiProvider, isAiLive } from "@server/ai";
import { aiLimits, maxUploadMb } from "@server/ai/settings";
import { readingsToday } from "@server/reading";
import { getStore } from "@server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const store = getStore();
  const { dailyRuns } = aiLimits();
  // Missing when the count cannot be read; the page then leaves the number out.
  const used = isAiLive() ? await readingsToday(store).catch(() => undefined) : undefined;
  return NextResponse.json({
    ai: isAiLive() ? aiProvider().label : null,
    aiDaily: dailyRuns,
    aiLeft: used === undefined ? undefined : Math.max(0, dailyRuns - used),
    maxUploadMb: maxUploadMb(),
    durable: store.durable,
  });
}
