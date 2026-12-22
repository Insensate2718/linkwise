/** Newline-delimited JSON events streamed by POST /api/doctor. */
export type DoctorEvent =
  | { type: "text"; text: string }
  | { type: "tool"; name: string; input: unknown }
  | { type: "done"; toolCounts: Record<string, number>; model: string }
  | { type: "error"; message: string };
