"use client";

import { useRef, useState } from "react";
import type { DoctorEvent } from "@/lib/doctor/events";
import type { LinkInputs } from "@/lib/linkbudget";

type Phase = "idle" | "running" | "done" | "error" | "unconfigured";

const TOOL_LABEL: Record<string, string> = {
  compute_link: "compute_link",
  sweep_elevation: "sweep_elevation",
  try_change: "try_change",
};

export default function DoctorPanel({ inputs, disabled }: { inputs: LinkInputs; disabled: boolean }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [tools, setTools] = useState<Record<string, number>>({});
  const abortRef = useRef<AbortController | null>(null);

  const run = async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setAnswer("");
    setError(null);
    setTools({});
    setPhase("running");

    try {
      const res = await fetch("/api/doctor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inputs, question: question.trim() || undefined }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const msg = await res
          .json()
          .then((j: { error?: string }) => j.error)
          .catch(() => undefined);
        if (res.status === 503) {
          setPhase("unconfigured");
          return;
        }
        throw new Error(msg ?? `Request failed (${res.status}).`);
      }

      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = "";
      let finished = false;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += value;
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const ev = JSON.parse(line) as DoctorEvent;
          if (ev.type === "text") setAnswer((a) => a + ev.text);
          else if (ev.type === "tool") setTools((t) => ({ ...t, [ev.name]: (t[ev.name] ?? 0) + 1 }));
          else if (ev.type === "error") throw new Error(ev.message);
          else if (ev.type === "done") finished = true;
        }
      }
      if (!finished) throw new Error("The connection closed before the diagnosis finished. Please try again.");
      setPhase("done");
    } catch (e) {
      if (ctrl.signal.aborted) return;
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setPhase("error");
    }
  };

  const running = phase === "running";
  const toolLine = Object.entries(tools)
    .map(([name, n]) => `${TOOL_LABEL[name] ?? name} ×${n}`)
    .join(", ");

  return (
    <section aria-labelledby="doctor-title" className="rounded-lg border border-line bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="doctor-title" className="text-sm font-semibold">
          Link Doctor
        </h2>
        <span className="text-xs text-muted">Claude, checking its work with this calculator</span>
      </div>
      <p className="mt-1 text-xs text-muted">
        Finds what limits your link and tests fixes by rerunning the calculator. Every number it quotes is computed,
        not guessed.
      </p>

      <form
        className="mt-3 flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (!running && !disabled) void run();
        }}
      >
        <label htmlFor="doctor-q" className="sr-only">
          Optional question for the Link Doctor
        </label>
        <input
          id="doctor-q"
          value={question}
          maxLength={500}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Optional: Why does my uplink fail below 15°?"
          className="h-10 min-w-0 flex-1 rounded-md border border-line bg-surface-2 px-3 text-sm placeholder:text-muted/80"
        />
        <button
          type="submit"
          disabled={running || disabled}
          className="h-10 shrink-0 rounded-md bg-accent px-4 text-sm font-semibold text-accent-fg transition-opacity disabled:cursor-not-allowed disabled:opacity-50"
        >
          {running ? "Diagnosing…" : "Diagnose my link"}
        </button>
      </form>
      {disabled && <p className="mt-2 text-xs text-warn">Fix the invalid inputs first.</p>}

      {phase === "unconfigured" && (
        <p role="status" className="mt-3 rounded-md border border-line bg-surface-2 px-3 py-2 text-sm text-muted">
          Link Doctor is not configured on this server. The calculator works without it.
        </p>
      )}

      {(answer || running || error) && phase !== "unconfigured" && (
        <div className="mt-3 rounded-md border border-line bg-surface-2 p-3 sm:p-4" aria-live="polite" aria-busy={running}>
          {answer ? (
            <div className="text-sm leading-relaxed whitespace-pre-wrap">{answer}</div>
          ) : running ? (
            <p className="text-sm text-muted">{toolLine ? "Running the calculator…" : "Reading your link…"}</p>
          ) : null}
          {error && (
            <p role="alert" className="mt-2 text-sm text-bad">
              {error}
            </p>
          )}
          {toolLine && <p className="num mt-3 border-t border-line pt-2 text-xs text-muted">Tools used: {toolLine}</p>}
        </div>
      )}
    </section>
  );
}
