// Content hash (mw-e00.18): one fingerprint of all loaded content, so saves and replays can tell
// whether they were recorded against the same data. It is computed over canonical JSON (object keys
// sorted, entries sorted by type then id), so file names, file order and key order never change it;
// any change to a value, including a schema default, does.

/**
 * Canonical JSON: like `JSON.stringify` but with object keys sorted and `undefined` properties
 * dropped. Class instances (e.g. `ContentRef`) serialise as their own enumerable fields.
 */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (typeof value === 'object' && value !== null) {
    const fields = Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`);
    return `{${fields.join(',')}}`;
  }
  return JSON.stringify(value);
}

// The 64-bit state is kept as two unsigned 32-bit halves: every product below stays under 2^53, so
// plain numbers are exact. BigInt arithmetic per byte was the largest single cost of loading content.
const FNV_OFFSET_HIGH = 0xcbf29ce4;
const FNV_OFFSET_LOW = 0x84222325;
/** The FNV prime is 2^40 + 0x1b3: multiply by the low part, and add the low half shifted by 40. */
const FNV_PRIME_LOW = 0x1b3;
const TWO_32 = 0x100000000;

/** 64-bit FNV-1a over the UTF-8 bytes of `text`, as 16 lowercase hex digits. Not cryptographic. */
export function fnv1a64(text: string): string {
  let high = FNV_OFFSET_HIGH;
  let low = FNV_OFFSET_LOW;
  for (const byte of new TextEncoder().encode(text)) {
    const mixed = (low ^ byte) >>> 0;
    const product = mixed * FNV_PRIME_LOW;
    const carry = Math.floor(product / TWO_32);
    high = (high * FNV_PRIME_LOW + carry + ((mixed << 8) >>> 0)) >>> 0;
    low = product >>> 0;
  }
  return high.toString(16).padStart(8, '0') + low.toString(16).padStart(8, '0');
}
