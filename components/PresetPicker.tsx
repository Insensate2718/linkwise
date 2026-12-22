"use client";

import { PRESETS, type Preset } from "@/lib/linkbudget";

interface Props {
  activeId: string | null;
  onPick: (preset: Preset) => void;
}

export default function PresetPicker({ activeId, onPick }: Props) {
  const active = PRESETS.find((p) => p.id === activeId);
  return (
    <section aria-labelledby="presets-title" className="rounded-lg border border-line bg-surface p-3">
      <h2 id="presets-title" className="mb-2 px-1 text-sm font-semibold">
        Start from a preset
      </h2>
      <div className="grid grid-cols-2 gap-2">
        {PRESETS.map((p) => {
          const on = p.id === activeId;
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={on}
              onClick={() => onPick(p)}
              className={`flex flex-col items-start gap-1 rounded-md border px-3 py-2 text-left transition-colors ${
                on ? "border-accent bg-accent/10" : "border-line bg-surface-2 hover:border-muted"
              }`}
            >
              <span className="text-sm leading-tight font-medium">{p.name}</span>
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold tracking-wide uppercase ${
                  p.example ? "bg-surface text-muted" : "bg-accent/15 text-accent"
                }`}
              >
                {p.example ? "Example values" : "Your values"}
              </span>
            </button>
          );
        })}
      </div>
      {active && <p className="mt-2 px-1 text-xs text-muted">{active.description}</p>}
    </section>
  );
}
