"use client";
// The reviewer's name. There is no sign-in in this version: the name is typed once and stored in
// this browser, and every decision is recorded with it (see the Governance page for this limit).
import { useSyncExternalStore } from "react";

const KEY = "legal-reviewer-actor";
const EVENT = "actor-changed";

export function getActor(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem(KEY) ?? "";
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

// The name typed in the Reviewer box, kept in this browser.
export function useActor(): string {
  return useSyncExternalStore(subscribe, getActor, () => "");
}

export function ActorBox() {
  const actor = useActor();
  return (
    <label className="who">
      <span>Reviewer</span>
      <input
        type="text"
        aria-label="Reviewer"
        placeholder="Your name"
        value={actor}
        onChange={(e) => {
          localStorage.setItem(KEY, e.target.value);
          window.dispatchEvent(new Event(EVENT));
        }}
      />
    </label>
  );
}
