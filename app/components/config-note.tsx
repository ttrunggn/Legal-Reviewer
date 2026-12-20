"use client";
// Shows what is switched on: AI layer (provider key set?) and where data is stored.
import { useEffect, useState } from "react";

export interface AppConfig {
  ai: boolean;
  aiProvider: string;
  aiModel: string;
  store: "supabase" | "file";
  durable: boolean;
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

export function ConfigNote() {
  const cfg = useConfig();
  if (!cfg) return null;
  return (
    <>
      {!cfg.durable && (
        <div className="note">
          Demo storage: reviews are kept in temporary server storage and may disappear. Connect Supabase to keep them (see README).
        </div>
      )}
      {!cfg.ai && (
        <div className="note">
          AI layer is off (no key set for {cfg.aiProvider}). Rule checks still run; contradictions that need reading for meaning will not be
          found until a key is added.
        </div>
      )}
    </>
  );
}
