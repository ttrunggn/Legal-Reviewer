"use client";
// A paragraph of the contract with the quoted words marked, for "Read and sign".
import type { Issue, Review } from "@core/types";

interface Mark {
  from: number;
  to: number;
  issue: Issue;
  place: number; // which of the finding's quotes
}

// Marks never overlap: the chosen finding wins, then the shorter quote.
export function marksByParagraph(review: Review, currentId?: string): Map<number, Mark[]> {
  const all = new Map<number, Mark[]>();
  for (const issue of review.result.issues)
    issue.evidence.forEach((e, place) => {
      const at = e.found === false ? -1 : (review.result.doc.paragraphs[e.paraIdx]?.text.indexOf(e.quote) ?? -1);
      if (at < 0) return;
      all.set(e.paraIdx, [...(all.get(e.paraIdx) ?? []), { from: at, to: at + e.quote.length, issue, place }]);
    });
  for (const [p, list] of all) {
    const rank = (m: Mark) => (m.issue.id === currentId ? 0 : 1);
    const kept: Mark[] = [];
    for (const m of [...list].sort((a, b) => rank(a) - rank(b) || a.to - a.from - (b.to - b.from)))
      if (!kept.some((k) => m.from < k.to && k.from < m.to)) kept.push(m);
    all.set(
      p,
      kept.sort((a, b) => a.from - b.from),
    );
  }
  return all;
}

export function Marked({
  text,
  marks,
  currentId,
  onOpen,
}: {
  text: string;
  marks: Mark[];
  currentId?: string;
  onOpen: (issueId: string, place: number) => void;
}) {
  if (marks.length === 0) return text;
  const out: React.ReactNode[] = [];
  let at = 0;
  for (const m of marks) {
    if (m.from > at) out.push(text.slice(at, m.from));
    out.push(
      <mark
        key={m.from}
        className={`${m.issue.severity} ${m.issue.id === currentId ? "on" : ""}`}
        data-place={m.place}
        title={m.issue.title}
        onClick={() => onOpen(m.issue.id, m.place)}
      >
        {text.slice(m.from, m.to)}
      </mark>,
    );
    at = m.to;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}
