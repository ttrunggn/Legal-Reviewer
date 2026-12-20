// Tells the UI what is switched on, without revealing any key.
import { NextResponse } from "next/server";
import { aiModel, aiProvider, isAiConfigured, isAiSimulated } from "@server/ai";
import { getStore } from "@server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  const store = getStore();
  return NextResponse.json({
    ai: isAiConfigured(),
    aiProvider: aiProvider().label,
    aiModel: aiModel(),
    aiSimulated: isAiSimulated(), // true = findings file, not a live model
    store: store.kind,
    durable: store.durable,
  });
}
