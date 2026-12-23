// A count drawn as cells ("14 of 18 found"), and the details that stay one click away.
import { plural } from "./badges";

// `rest` says what the cells that are not filled mean: something missed (hollow) or something that
// is neither good nor a miss, such as a fund's "no change needed" (ochre).
export function Tally({ done, total, label, rest = "missed" }: { done: number; total: number; label: string; rest?: "missed" | "other" }) {
  if (total === 0) return null;
  return (
    <span className="bar tally" role="img" aria-label={`${done} of ${total} ${label}`}>
      {Array.from({ length: total }, (_, n) => (
        <i key={n} className={n < done ? "yes" : rest} />
      ))}
    </span>
  );
}

// One measured pair: planted problems found, and findings that were real.
export function ScoreBars({ found, total, real, reported }: { found: number; total: number; real: number; reported: number }) {
  const pct = (a: number, b: number) => (b === 0 ? "n/a" : `${Math.round((a / b) * 100)}%`);
  return (
    <div className="scores">
      <div>
        <b className="stat">{pct(found, total)}</b> of planted problems found
        <Tally done={found} total={total} label="planted problems found" />
        <span className="muted small">
          {found} of {total} found, {total - found} missed
        </span>
      </div>
      <div>
        <b className="stat">{pct(real, reported)}</b> of findings were real
        <Tally done={real} total={reported} label="findings were real" />
        <span className="muted small">
          {real} of {reported} real, {plural(reported - real, "false alarm")}
        </span>
      </div>
    </div>
  );
}
