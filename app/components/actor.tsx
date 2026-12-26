"use client";
// The reviewer's name. There is no sign-in in this version: the name is typed once and stored in
// this browser, and every decision is recorded with it (see docs/GOVERNANCE.md for this limit).
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";

const KEY = "legal-reviewer-actor";
const EVENT = "actor-changed";

export function getActor(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem(KEY) ?? "";
}

export function saveActor(name: string) {
  localStorage.setItem(KEY, name);
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

// The name typed in the Your name box, kept in this browser.
export function useActor(): string {
  return useSyncExternalStore(subscribe, getActor, () => "");
}

// Only on the pages where something is recorded under it.
export function ActorBox() {
  const actor = useActor();
  const path = usePathname();
  if (path !== "/new" && !path.startsWith("/reviews")) return null;
  return (
    <label className="who">
      <span>Your name</span>
      <input type="text" aria-label="Your name" placeholder="Your name" value={actor} onChange={(e) => saveActor(e.target.value)} />
    </label>
  );
}
