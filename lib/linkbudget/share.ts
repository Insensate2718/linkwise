import { LinkInputsSchema, type LinkInputs } from "./types";

const HASH_KEY = "s";

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(s: string): string {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** Encode inputs as compact base64url JSON. */
export function encodeInputs(inputs: LinkInputs): string {
  return toBase64Url(JSON.stringify(inputs));
}

/** Decode and validate; returns null for anything malformed or out of range. */
export function decodeInputs(encoded: string): LinkInputs | null {
  try {
    const parsed = LinkInputsSchema.safeParse(JSON.parse(fromBase64Url(encoded)));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** "#s=<encoded>" */
export function toShareHash(inputs: LinkInputs): string {
  return `#${HASH_KEY}=${encodeInputs(inputs)}`;
}

/** Read inputs from a location hash such as "#s=…". */
export function fromShareHash(hash: string): LinkInputs | null {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const value = params.get(HASH_KEY);
  return value ? decodeInputs(value) : null;
}
