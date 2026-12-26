// What the AI read and found fine, kept so that a person can check it: a wrong assumption hides where the AI
// says nothing. Fine, not in the contract, not proven and not read are four different things here.
import type { ItemReading, Review } from "../types";
import { GUIDES } from "../checks/guides.generated";
import { ITEMS } from "../signoff/items";

export interface Proof extends ItemReading {
  id: string;
  n: number; // of the fine ones, in the order of the contract
  spots: { para: number; from: number; to: number }[]; // where its quotes stand; one per quote that is found
  invented: string[]; // quotes that are not in the contract
}
export interface Evidence {
  fine: Proof[];
  silent: Proof[]; // the contract says nothing about it
  unproven: Proof[]; // called fine, without words from the contract to show for it
  problems: number; // those are the numbered notes
  unread: { name: string; who: string }[]; // items the AI gave no evidence for
}

// Why there is nothing to show, or what there is.
export function evidenceOf(review: Review): Evidence | string {
  const { ai, readings, doc } = review.result;
  if (ai.status !== "ok") return "The AI has not read this contract, so it has no evidence to show.";
  if (!readings) return "The AI read this contract before the app kept its evidence.";
  if (readings.length === 0) return "The AI gave no evidence for this contract.";
  const all = readings.map((r, k): Proof => {
    const found = r.quotes.filter((q) => q.found !== false);
    const spots = found.flatMap((q) => {
      const from = doc.paragraphs[q.paraIdx]?.text.indexOf(q.quote) ?? -1;
      return from < 0 ? [] : [{ para: q.paraIdx, from, to: from + q.quote.length }];
    });
    return { ...r, id: `read-${k}`, n: 0, spots, invented: r.quotes.filter((q) => q.found === false).map((q) => q.quote) };
  });
  const top = (p: Proof) => p.spots[0].para + p.spots[0].from / 1e6;
  const claimed = all.filter((p) => p.verdict === "fine");
  const proven = (p: Proof) => p.spots.length > 0 && p.invented.length === 0;
  const named = new Set(readings.map((r) => r.item));
  return {
    fine: claimed
      .filter(proven)
      .sort((a, b) => top(a) - top(b))
      .map((p, k) => ({ ...p, n: k + 1 })),
    silent: all.filter((p) => p.verdict === "not-found"),
    unproven: claimed.filter((p) => !proven(p)),
    problems: all.filter((p) => p.verdict === "problem").length,
    unread: ITEMS.filter((i) => !named.has(i.id)).map((i) => ({
      name: i.name,
      who: GUIDES.some((g) => g.item === i.id)
        ? "The AI was asked about it and gave no evidence."
        : i.covers === "all"
          ? "Not asked of the AI. The app's own rules look for it."
          : "Not asked of the AI. A person checks it.",
    })),
  };
}

// 1, 2, ... 27 as a, b, ... aa: letters, so that nobody takes them for the numbers of the problems.
export const letters = (n: number): string => (n < 1 ? "" : letters(Math.floor((n - 1) / 26)) + String.fromCharCode(97 + ((n - 1) % 26)));
