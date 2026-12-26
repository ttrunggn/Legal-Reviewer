// Netlify background function: runs one AI reading, for up to 15 minutes (a normal request there is
// stopped after 60 seconds). The app calls it with a review id after it has saved and counted the
// request. It takes only a reading that is waiting to start, so calling it from outside starts nothing.
import { runReading } from "../../src/server/reading";
import { getStore } from "../../src/server/store";

export default async function handler(req: Request) {
  const { id } = (await req.json().catch(() => ({}))) as { id?: unknown };
  if (typeof id === "string" && id) await runReading(getStore(), id);
}

export const config = { background: true };
