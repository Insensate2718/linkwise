"use client";

import { useEffect, useMemo, useState } from "react";
import {
  DEFAULT_INPUTS,
  LinkInputsSchema,
  computeLink,
  fromShareHash,
  minElevationForMargin,
  sensitivity,
  sweepElevation,
  toShareHash,
  type LinkInputs,
  type Preset,
} from "@/lib/linkbudget";
import DoctorPanel from "./DoctorPanel";
import InputPanel from "./InputPanel";
import MarginChart from "./MarginChart";
import PresetPicker from "./PresetPicker";
import ResultsCard from "./ResultsCard";
import SensitivityBars from "./SensitivityBars";

const STORAGE_KEY = "linkwise:v1";
const DEBOUNCE_MS = 150;

interface Saved {
  inputs: LinkInputs;
  presetId: string | null;
}

function loadSaved(): Saved | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as { inputs?: unknown; presetId?: unknown };
    const parsed = LinkInputsSchema.safeParse(data.inputs);
    if (!parsed.success) return null;
    return { inputs: parsed.data, presetId: typeof data.presetId === "string" ? data.presetId : null };
  } catch {
    return null;
  }
}

function save(s: Saved) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    // Private mode or storage full: the app still works, it just won't remember.
  }
}

export default function Calculator() {
  const [inputs, setInputs] = useState<LinkInputs>(DEFAULT_INPUTS);
  const [presetId, setPresetId] = useState<string | null>("uhf-downlink");
  const [debounced, setDebounced] = useState<LinkInputs>(DEFAULT_INPUTS);
  const [lastValid, setLastValid] = useState<LinkInputs>(DEFAULT_INPUTS);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");

  // Restore from a share link first, then from localStorage, after hydration so the server
  // HTML (defaults) and the first client render match. This effect only reads, so it is safe
  // to run twice (React dev mode does); the share hash stays until the user's first edit.
  useEffect(() => {
    const apply = (s: Saved) => {
      setInputs(s.inputs);
      setDebounced(s.inputs);
      setLastValid(s.inputs);
      setPresetId(s.presetId);
    };
    const fromHash = fromShareHash(window.location.hash);
    if (fromHash) apply({ inputs: fromHash, presetId: null });
    else {
      const saved = loadSaved();
      if (saved) apply(saved);
    }

    const onHash = () => {
      const h = fromShareHash(window.location.hash);
      if (h) apply({ inputs: h, presetId: null });
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // Debounced recompute. Storage is written only here, 150 ms after inputs settle, never
  // directly on mount, so a restore can't be overwritten by the defaults.
  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(inputs);
      if (LinkInputsSchema.safeParse(inputs).success) save({ inputs, presetId });
    }, DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [inputs, presetId]);

  const parsedNow = useMemo(() => LinkInputsSchema.safeParse(inputs), [inputs]);
  const errors = useMemo(() => {
    const out: Partial<Record<keyof LinkInputs, string>> = {};
    if (!parsedNow.success) {
      for (const issue of parsedNow.error.issues) {
        const key = issue.path[0] as keyof LinkInputs;
        if (key && !out[key]) {
          out[key] = issue.code === "invalid_type" ? "Enter a number" : capitalise(issue.message);
        }
      }
    }
    return out;
  }, [parsedNow]);

  const parsedDebounced = useMemo(() => LinkInputsSchema.safeParse(debounced), [debounced]);
  if (parsedDebounced.success && parsedDebounced.data !== lastValid && !sameInputs(parsedDebounced.data, lastValid)) {
    setLastValid(parsedDebounced.data);
  }
  const stale = !parsedNow.success;

  const computed = useMemo(() => {
    const result = computeLink(lastValid);
    return {
      result,
      sweep: sweepElevation(lastValid, 1),
      minElevTarget: minElevationForMargin(lastValid, lastValid.targetMarginDb),
      minElevZero: minElevationForMargin(lastValid, 0),
      sens: sensitivity(lastValid),
    };
  }, [lastValid]);

  const edit = (patch: Partial<LinkInputs>) => {
    clearShareHash();
    setInputs((prev) => ({ ...prev, ...patch }));
  };

  const onPick = (p: Preset) => {
    clearShareHash();
    setInputs(p.inputs);
    setDebounced(p.inputs);
    setPresetId(p.id);
  };

  const onCopy = async () => {
    const url = `${window.location.origin}${window.location.pathname}${toShareHash(lastValid)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopyState("copied");
    } catch {
      window.prompt("Copy this link:", url);
      setCopyState("failed");
    }
    setTimeout(() => setCopyState("idle"), 2000);
  };

  return (
    <div className="mx-auto grid max-w-7xl grid-cols-1 gap-4 px-3 py-4 sm:px-6 sm:py-6 lg:grid-cols-[minmax(340px,420px)_minmax(0,1fr)] lg:gap-6">
      <aside className="flex flex-col gap-3" aria-label="Inputs">
        <PresetPicker activeId={presetId} onPick={onPick} />
        <InputPanel inputs={inputs} errors={errors} onChange={edit} />
      </aside>

      <main className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-base font-semibold">
            {lastValid.direction === "uplink" ? "Uplink" : "Downlink"} budget
            <span className="ml-2 text-sm font-normal text-muted">
              {lastValid.freqMHz} MHz · {lastValid.altitudeKm} km orbit
            </span>
          </h1>
          <button
            type="button"
            onClick={onCopy}
            className="rounded-md border border-line bg-surface px-3 py-1.5 text-sm font-medium hover:border-accent"
          >
            {copyState === "copied" ? "Link copied" : "Copy share link"}
          </button>
        </div>
        <ResultsCard
          result={computed.result}
          targetMarginDb={lastValid.targetMarginDb}
          elevationDeg={lastValid.elevationDeg}
          stale={stale}
        />
        <MarginChart
          sweep={computed.sweep}
          elevationDeg={lastValid.elevationDeg}
          currentMarginDb={computed.result.marginDb}
          targetMarginDb={lastValid.targetMarginDb}
          minElevTarget={computed.minElevTarget}
          minElevZero={computed.minElevZero}
        />
        <SensitivityBars items={computed.sens} />
        <DoctorPanel inputs={lastValid} disabled={stale} />
      </main>
    </div>
  );
}

/** Once the user edits, the share link no longer describes the page: drop it from the URL. */
function clearShareHash() {
  if (fromShareHash(window.location.hash)) {
    history.replaceState(null, "", window.location.pathname + window.location.search);
  }
}

function sameInputs(a: LinkInputs, b: LinkInputs): boolean {
  return (Object.keys(a) as (keyof LinkInputs)[]).every((k) => Object.is(a[k], b[k]));
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
