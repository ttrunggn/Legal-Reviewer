import type { Place } from "@server/example";

// Two sentences of the same contract, side by side, with the amounts marked. `short` leaves out what follows
// the amount in a long sentence; the guided example shows it in full.
export function Places({ places, match, short }: { places: Place[]; match?: boolean; short?: boolean }) {
  return (
    <div className={`places ${match ? "match" : ""}`}>
      {places.map((p) => (
        <figure key={p.where}>
          <figcaption>{p.where} says</figcaption>
          <b className="amount">{p.value}</b>
          <blockquote>
            {p.before}
            <mark className={match ? "ok" : "S1"}>{p.value}</mark>
            {short && p.after.length > 1 ? " …" : p.after}
          </blockquote>
        </figure>
      ))}
    </div>
  );
}
