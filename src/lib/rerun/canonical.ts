import { keccak256, toBytes } from "viem";

/*
 * Canonical JSON: object keys sorted, no whitespace, numbers as JSON prints them. The hash of a task input or result is
 * keccak256 of these UTF-8 bytes, so the browser, the server, the example agent and anyone else get the same hash for the same
 * content, and a stored copy can be checked against the hash anchored on chain.
 */
export function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") {
    if (typeof value === "number" && !Number.isFinite(value)) throw new Error("non-finite number");
    if (value === undefined) throw new Error("undefined is not JSON");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map((v) => canonical(v)).join(",")}]`;
  const keys = Object.keys(value as Record<string, unknown>)
    .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`).join(",")}}`;
}

export const hashText = (text: string) => keccak256(toBytes(text));
export const hashJson = (value: unknown) => hashText(canonical(value));
