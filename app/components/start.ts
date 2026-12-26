"use client";
// Sends one document (a file or a sample) to be checked, and gives back the id of its review.
export async function startReview(fields: Record<string, string | File>): Promise<string> {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  const r = await fetch("/api/reviews", { method: "POST", body: form });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error);
  return j.id;
}
