"use client";

import { useId, useState } from "react";
import {
  MODULATIONS,
  MODULATION_KEYS,
  MODULATION_NOTE,
  requiredEbN0For,
  type LinkInputs,
  type ModulationKey,
} from "@/lib/linkbudget";
import { SECTIONS, type FieldMeta, type NumericField } from "./fields";
import { fmtRate } from "./format";

interface Props {
  inputs: LinkInputs;
  errors: Partial<Record<keyof LinkInputs, string>>;
  onChange: (patch: Partial<LinkInputs>) => void;
}

export default function InputPanel({ inputs, errors, onChange }: Props) {
  const uplink = inputs.direction === "uplink";
  const sectionNote: Record<string, string> = {
    transmitter: uplink ? "Ground station" : "Satellite",
    receiver: uplink ? "Satellite" : "Ground station",
  };

  const setNumber = (key: NumericField, value: number) => {
    if (key === "requiredEbN0Db") {
      const table = requiredEbN0For(inputs.modulation);
      onChange(table !== null && table !== value ? { requiredEbN0Db: value, modulation: "custom" } : { requiredEbN0Db: value });
      return;
    }
    onChange({ [key]: value });
  };

  const setModulation = (key: ModulationKey) => {
    const table = requiredEbN0For(key);
    onChange(table === null ? { modulation: key } : { modulation: key, requiredEbN0Db: table });
  };

  return (
    <div className="flex flex-col gap-3">
      <fieldset className="rounded-lg border border-line bg-surface p-3">
        <legend className="sr-only">Link direction</legend>
        <div className="grid grid-cols-2 gap-1 rounded-md bg-surface-2 p-1" role="radiogroup" aria-label="Link direction">
          {(["downlink", "uplink"] as const).map((d) => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={inputs.direction === d}
              onClick={() => onChange({ direction: d })}
              className={`rounded px-3 py-1.5 text-sm font-medium capitalize transition-colors ${
                inputs.direction === d ? "bg-surface text-fg shadow-sm" : "text-muted hover:text-fg"
              }`}
            >
              {d}
              <span className="ml-1 hidden text-xs font-normal text-muted min-[400px]:inline">
                {d === "downlink" ? "sat → ground" : "ground → sat"}
              </span>
            </button>
          ))}
        </div>
      </fieldset>

      {SECTIONS.map((section) => (
        <details key={section.id} open className="group rounded-lg border border-line bg-surface">
          <summary className="flex cursor-pointer items-center justify-between gap-2 px-4 py-2.5 select-none">
            <span className="flex items-center gap-2 text-sm font-semibold">
              <Chevron />
              {section.title}
            </span>
            {sectionNote[section.id] && <span className="text-xs text-muted">{sectionNote[section.id]}</span>}
          </summary>
          <div className="grid grid-cols-1 gap-x-4 gap-y-3 border-t border-line px-4 pt-3 pb-4 min-[480px]:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            {section.id === "signal" && (
              <ModulationField value={inputs.modulation} onChange={setModulation} />
            )}
            {section.fields.map((f) => (
              <NumberField
                key={f.key}
                meta={f}
                value={inputs[f.key]}
                error={errors[f.key]}
                onChange={(v) => setNumber(f.key, v)}
                hint={f.key === "dataRateBps" && Number.isFinite(inputs.dataRateBps) ? fmtRate(inputs.dataRateBps) : undefined}
              />
            ))}
          </div>
        </details>
      ))}
    </div>
  );
}

function ModulationField({ value, onChange }: { value: ModulationKey; onChange: (k: ModulationKey) => void }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1 min-[480px]:col-span-2 lg:col-span-1 xl:col-span-2">
      <div className="flex items-center gap-1.5">
        <label htmlFor={id} className="text-xs font-medium text-muted">
          Modulation &amp; coding
        </label>
        <InfoTip text={MODULATION_NOTE} />
      </div>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value as ModulationKey)}
        className="h-9 w-full rounded-md border border-line bg-surface-2 px-2 text-sm"
      >
        {MODULATION_KEYS.map((k) => {
          const m = MODULATIONS[k];
          return (
            <option key={k} value={k}>
              {m.label}
              {m.requiredEbN0Db !== null ? ` (${m.requiredEbN0Db} dB)` : ""}
            </option>
          );
        })}
      </select>
    </div>
  );
}

interface FieldProps {
  meta: FieldMeta;
  value: number;
  error?: string;
  hint?: string;
  onChange: (v: number) => void;
}

/**
 * Keeps the typed text locally so partial entries like "0." or "-" survive,
 * and re-syncs when the value changes from outside (preset, share link).
 */
function NumberField({ meta, value, error, hint, onChange }: FieldProps) {
  const id = useId();
  const errId = `${id}-err`;
  const [text, setText] = useState(() => toText(value));
  const [synced, setSynced] = useState(value);
  if (!Object.is(value, synced)) {
    setSynced(value);
    if (!Object.is(parse(text), value)) setText(toText(value));
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1.5">
        <label htmlFor={id} className="text-xs font-medium text-muted">
          {meta.label}
        </label>
        <InfoTip text={`${meta.help} Range ${meta.min}–${meta.max} ${meta.unit}.`} />
      </div>
      <div
        className={`flex h-9 items-center rounded-md border bg-surface-2 focus-within:ring-2 focus-within:ring-accent ${
          error ? "border-bad" : "border-line"
        }`}
      >
        <input
          id={id}
          type="number"
          inputMode="decimal"
          step={meta.step}
          min={meta.min}
          max={meta.max}
          value={text}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errId : undefined}
          onChange={(e) => {
            setText(e.target.value);
            const v = parse(e.target.value);
            setSynced(v);
            onChange(v);
          }}
          className="num h-full w-full min-w-0 bg-transparent px-2.5 text-sm outline-none"
        />
        <span className="shrink-0 pr-2.5 text-xs text-muted">{meta.unit}</span>
      </div>
      {error ? (
        <p id={errId} className="text-xs text-bad">
          {error}
        </p>
      ) : hint ? (
        <p className="num text-xs text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

function parse(text: string): number {
  return text.trim() === "" ? NaN : Number(text);
}

function toText(v: number): string {
  return Number.isFinite(v) ? String(Number(v.toPrecision(10))) : "";
}

export function InfoTip({ text }: { text: string }) {
  const id = useId();
  return (
    <span className="group/tip relative inline-flex">
      <button
        type="button"
        aria-label="More information"
        aria-describedby={id}
        className="flex h-4 w-4 items-center justify-center rounded-full border border-line text-[10px] leading-none text-muted hover:text-fg"
      >
        i
      </button>
      <span
        id={id}
        role="tooltip"
        className="pointer-events-none invisible absolute top-5 left-1/2 z-20 w-60 -translate-x-1/2 rounded-md border border-line bg-surface px-2.5 py-2 text-xs leading-snug text-fg opacity-0 shadow-lg transition-opacity group-focus-within/tip:visible group-focus-within/tip:opacity-100 group-hover/tip:visible group-hover/tip:opacity-100"
      >
        {text}
      </span>
    </span>
  );
}

function Chevron() {
  return (
    <svg className="chevron h-3 w-3 text-muted transition-transform" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M4 2 L8 6 L4 10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
