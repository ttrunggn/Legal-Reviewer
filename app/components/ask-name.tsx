"use client";
// Asks for the reviewer's name at the moment it is first needed, beside the button that was pressed, and then
// goes on with what the button does. A sample opens without a name (see GUEST in src/server/samples.ts).
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { getActor, saveActor } from "./actor";

type Answer = (name: string | null) => void; // null = somebody pressed Cancel
let ask: ((answer: Answer) => void) | null = null;

export function needName(): Promise<string | null> {
  const name = getActor().trim();
  // Without the box on the page, the server refuses and its message is shown.
  if (name || !ask) return Promise.resolve(name);
  return new Promise((resolve) => ask!(resolve));
}

const EDGE = 12;

export function AskName() {
  const [answer, setAnswer] = useState<{ give: Answer } | null>(null);
  const [name, setName] = useState("");
  const pressed = useRef<HTMLElement | null>(null);
  const waiting = useRef<Answer | null>(null);
  const box = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    const remember = (e: MouseEvent) => {
      const button = (e.target as Element).closest?.<HTMLElement>("button");
      if (button && !box.current?.contains(button)) pressed.current = button;
    };
    document.addEventListener("click", remember, true);
    ask = (give) => {
      waiting.current?.(null); // another button was pressed meanwhile
      waiting.current = give;
      setName("");
      setAnswer({ give });
    };
    return () => {
      document.removeEventListener("click", remember, true);
      ask = null;
    };
  }, []);

  // Under the button, or above it when there is no room, and never outside the window.
  useLayoutEffect(() => {
    const el = box.current;
    if (!answer || !el) return;
    const at = pressed.current?.getBoundingClientRect();
    const own = el.getBoundingClientRect();
    const left = Math.min(at?.left ?? EDGE, window.innerWidth - own.width - EDGE);
    const below = (at?.bottom ?? EDGE) + 8;
    const top = below + own.height + EDGE <= window.innerHeight ? below : (at?.top ?? 0) - own.height - 8;
    el.style.left = `${Math.max(EDGE, left)}px`;
    el.style.top = `${Math.max(EDGE, top)}px`;
  }, [answer]);

  if (!answer) return null;
  const done = (given: string | null) => {
    if (given) saveActor(given);
    waiting.current = null;
    setAnswer(null);
    if (!given) pressed.current?.focus();
    answer.give(given);
  };
  return (
    <form
      ref={box}
      className="ask-here"
      role="dialog"
      aria-label="Your name"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) done(name.trim());
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") done(null);
      }}
    >
      <label>
        <b>Your name</b>
        <input type="text" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <p className="small muted">Kept with what you add and decide, so your team can see who did it.</p>
      <div className="row">
        <button className="primary small-btn" disabled={!name.trim()}>
          Continue
        </button>
        <button type="button" className="small-btn" onClick={() => done(null)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
