/**
 * The only place that reads Claude configuration. Server-side only: never import this
 * from a client component. ANTHROPIC_API_KEY must never reach the browser or the logs.
 */

/** Current Sonnet; check https://docs.claude.com/en/docs/about-claude/models before changing. */
export const DEFAULT_MODEL = "claude-sonnet-5-5";

export function claudeModel(): string {
  return process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_MODEL;
}

export function hasApiKey(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
}
