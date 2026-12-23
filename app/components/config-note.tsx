"use client";
// Shows what is switched on: AI layer (provider key set?) and where data is stored.
import { useEffect, useState } from "react";

export interface AppConfig {
  ai: boolean;
  aiProvider: string;
  aiModel: string;
  aiSimulated?: boolean; // the AI layer reads a findings file instead of calling a model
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

export function StorageNote({ cfg }: { cfg: AppConfig | null }) {
  if (!cfg || cfg.durable) return null;
  return (
    <div className="note">
      Demo storage: reviews are kept in temporary server storage and may disappear. Connect Supabase to keep them (see README).
    </div>
  );
}

// The source of the AI findings. The first line is always visible; the rest opens on a click.
export function AiNote({ cfg, open }: { cfg: AppConfig | null; open?: boolean }) {
  if (!cfg) return null;
  if (cfg.ai && cfg.aiSimulated)
    return (
      <details className="note simulated" open={open}>
        <summary>AI layer source: findings file, not a live model</summary>
        <p>
          These AI findings ({cfg.aiModel}) were written in advance for the sample documents. They go through the same safeguards as a
          model&apos;s answer (exact quote check, &quot;needs human review&quot;), but they are not a measurement of gpt-6.2-sol or of any
          other model.
        </p>
      </details>
    );
  if (!cfg.ai)
    return (
      <div className="note">
        AI layer is off (no key set for {cfg.aiProvider}). Rule checks still run; contradictions that need reading for meaning will not be
        found until a key is added.
      </div>
    );
  return null;
}

export function ConfigNote() {
  const cfg = useConfig();
  return (
    <>
      <StorageNote cfg={cfg} />
      <AiNote cfg={cfg} open />
    </>
  );
}
