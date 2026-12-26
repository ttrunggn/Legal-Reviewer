import { excerpt } from "@core/review/present";
import type { Issue } from "@core/types";

// The quoted words, marked. A short quote is shown inside its sentence; in a long quote about two
// conflicting values, only the value is marked.
export function Quoted({ issue, text, quote, found }: { issue: Issue; text: string; quote: string; found: boolean }) {
  if (!found) return <span className="words">&ldquo;{quote}&rdquo;</span>;
  let part = { before: "", quote, after: "" };
  if (quote.length <= 60) part = excerpt(text, quote);
  else {
    const values = issue.title.match(/differs: (.+) vs (.+)$/)?.slice(1) ?? [];
    const v = values.find((x) => quote.includes(x));
    if (!v) return <span className="words">{quote}</span>;
    const at = quote.indexOf(v);
    part = { before: quote.slice(0, at), quote: v, after: quote.slice(at + v.length) };
  }
  return (
    <span className="words">
      {part.before}
      <mark className={issue.severity}>{part.quote}</mark>
      {part.after}
    </span>
  );
}
