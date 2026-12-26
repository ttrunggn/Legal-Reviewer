"use client";
// A signature as it is shown, and the way to take it back.
import { useState } from "react";
import type { Signature } from "@core/types";
import { when } from "../../components/badges";
import type { Act } from "./page";

export const TYPED_NAME =
  "Your name is typed, not checked: the app has no sign-in yet. It records who read this. It is not a legal signature.";

export function Signed({ signature: g }: { signature: Signature }) {
  return (
    <p>
      <b className="ok-text">Signed by {g.by}</b>, {when(g.at)}.{" "}
      {g.keptFrom && <>Kept from {g.keptFrom.fileName}, because nothing this section depends on has changed. </>}
      <span className="muted">“{g.statement}”</span>
    </p>
  );
}

export function TakeBack({ id, act }: { id: string; act: Act }) {
  const [note, setNote] = useState<string | null>(null);
  if (note === null)
    return (
      <div className="row">
        <button className="link" onClick={() => setNote("")}>
          Take the signature back…
        </button>
      </div>
    );
  return (
    <div className="row">
      <input
        type="text"
        aria-label="Why take it back"
        placeholder="Why? Kept in the history."
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <button className="small-btn" disabled={!note.trim()} onClick={() => act({ type: "withdraw-signature", sectionId: id, note })}>
        Take it back
      </button>
      <button className="link" onClick={() => setNote(null)}>
        Cancel
      </button>
    </div>
  );
}
