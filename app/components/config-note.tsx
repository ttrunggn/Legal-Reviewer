"use client";
// What is switched on in this copy of the app, as far as a person has to know it.
import { useEffect, useState } from "react";

export interface AppConfig {
  ai: string | null; // the company whose model reads the files people add, or null when no key is set
  aiDaily: number; // AI readings allowed a day, over the whole app
  aiLeft?: number; // of those, still free today; missing when they cannot be counted
  maxUploadMb: number;
  durable: boolean; // contracts are kept
}

export function useConfig() {
  const [cfg, setCfg] = useState<AppConfig | null>(null);
  useEffect(() => {
    fetch("/api/config")
      .then((r) => r.json())
      .then(setCfg)
      .catch(() => {});
  }, []);
  return cfg;
}

export function StorageNote({ cfg }: { cfg: AppConfig | null }) {
  if (!cfg || cfg.durable) return null;
  return <div className="note">This copy of the app has no database, so contracts may disappear after a while.</div>;
}

export const readingsLeft = (cfg: AppConfig) =>
  cfg.aiLeft === undefined
    ? `The AI reads up to ${cfg.aiDaily} files a day here.`
    : cfg.aiLeft > 0
      ? `AI readings left today: ${cfg.aiLeft} of ${cfg.aiDaily}.`
      : `Today's ${cfg.aiDaily} AI readings are used up. The count starts again at 00:00 UTC.`;
