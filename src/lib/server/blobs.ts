import "server-only";
import { MemoryKV } from "@/lib/memkv";
import { getStore } from "@/lib/server/store";
import { canonical, hashText } from "@/lib/rerun/canonical";

/*
 * Content-addressed storage for rerun reports, job specs and claims. The key IS keccak256 of the canonical JSON, so
 * nobody can overwrite someone else's entry with different content, and a reader checks what it got against the hash that
 * the contract holds (a job's claimHash / specHash, a runner's reportHash).
 * kv-gateway (KV_REST_API_URL + KV_REST_API_TOKEN) when configured; otherwise one instance's bounded memory, with a visible
 * "Not configured" notice in the app. Entries expire after 30 days.
 */

export const BLOB_TTL = 30 * 24 * 3600;
export const BLOB_MAX = 48_000;
export const BLOB_KINDS = ["report", "spec", "claim"] as const;
export type BlobKind = (typeof BLOB_KINDS)[number];

const mem = new MemoryKV(2_000, 16_000_000);

export const blobsConfigured = () => getStore() !== null;

export function blobKey(hash: string) {
  return `blob:${hash.toLowerCase()}`;
}

/** Validates the object's shape and returns its canonical text and hash, or an error. */
export function prepareBlob(value: unknown): { ok: true; text: string; hash: string; kind: BlobKind } | { ok: false; error: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { ok: false, error: "Send one JSON object." };
  const v = value as Record<string, unknown>;
  if (v.v !== 1) return { ok: false, error: "Field v must be 1." };
  const kind = typeof v.kind === "string" ? v.kind : "";
  if (!BLOB_KINDS.includes(kind as BlobKind)) return { ok: false, error: `Field kind must be one of ${BLOB_KINDS.join(", ")}.` };
  let text: string;
  try {
    text = canonical(value);
  } catch {
    return { ok: false, error: "The object holds values JSON cannot carry." };
  }
  if (text.length > BLOB_MAX) return { ok: false, error: `At most ${BLOB_MAX} characters once canonical.` };
  return { ok: true, text, hash: hashText(text), kind: kind as BlobKind };
}

export async function putBlob(text: string, hash: string): Promise<boolean> {
  const store = getStore();
  if (store) {
    await store.setEx(blobKey(hash), text, BLOB_TTL);
    return true;
  }
  return mem.set(blobKey(hash), text, BLOB_TTL);
}

export async function getBlob(hash: string): Promise<string | null> {
  if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) return null;
  const store = getStore();
  const text = store ? await store.get(blobKey(hash)) : mem.get(blobKey(hash));
  // Never serve something that does not hash to its key (a store could be shared or tampered with).
  return text && hashText(text).toLowerCase() === hash.toLowerCase() ? text : null;
}
