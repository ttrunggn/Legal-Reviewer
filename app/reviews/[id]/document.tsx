"use client";
// The document as the app read it, paragraph by paragraph, with every cited paragraph highlighted.
// Useful to check that parsing worked and to read a finding in context.
import { useEffect, useMemo, useRef } from "react";
import type { Review } from "@core/types";

export function DocumentView({ review, focus }: { review: Review; focus: number | null }) {
  const doc = review.result.doc;
  const cited = useMemo(() => {
    const m = new Map<number, string[]>();
    for (const i of review.result.issues)
      for (const e of i.evidence) m.set(e.paraIdx, [...(m.get(e.paraIdx) ?? []), `${i.severity} ${i.title}`]);
    return m;
  }, [review]);
  const ref = useRef<HTMLParagraphElement | null>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "center" });
  }, [focus]);
  return (
    <div className="grid" style={{ gridTemplateColumns: "minmax(0, 3fr) minmax(220px, 1fr)" }}>
      <div className="panel doc">
        {doc.paragraphs.map((p) => (
          <p
            key={p.idx}
            ref={p.idx === focus ? ref : undefined}
            className={`${p.isHeading ? "h" : ""} ${cited.has(p.idx) ? "hl" : ""}`}
            title={cited.get(p.idx)?.join("\n")}
            style={p.idx === focus ? { outline: "2px solid var(--accent)" } : undefined}
          >
            <span className="num">{p.idx}</span>
            {p.text}
          </p>
        ))}
      </div>
      <div>
        <div className="panel small">
          <b>Defined terms ({doc.definitions.length})</b>
          <ul style={{ paddingLeft: 18 }}>
            {doc.definitions.map((d, n) => (
              <li key={n}>
                {d.term} <span className="muted">({d.sectionId ?? "?"})</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="panel small">
          <b>Key facts found</b>
          <ul style={{ paddingLeft: 18 }}>
            {doc.facts.map((f, n) => (
              <li key={n}>
                {f.concept}: {f.value} <span className="muted">({f.sectionId ?? "?"})</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
