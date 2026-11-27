import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DATASET, type FileKey } from "@/lib/rerun/benchmark";
import type { EngineHooks, Loaded } from "@/lib/rerun/engine";

/*
 * Node side of the rerun engine (the /api/rerun route, scripts/rerun.ts and the tests). Data: the UCI archive first (8 s,
 * 1 MB cap, only the two pinned URLs, never a visitor-supplied URL), then the mirror shipped in public/data. Either copy must
 * hash to the pinned sha256 before it is used, so the mirror cannot be swapped silently either.
 */

const MAX_BYTES = 1_000_000;

async function fetchUpstream(url: string): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8_000);
  try {
    const res = await fetch(url, { signal: ctrl.signal, redirect: "error", cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const len = Number(res.headers.get("content-length") ?? "0");
    if (len > MAX_BYTES) throw new Error("larger than 1 MB");
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) throw new Error("larger than 1 MB");
    return buf.toString("utf8");
  } finally {
    clearTimeout(timer);
  }
}

export function mirrorPath(key: FileKey) {
  return path.join(process.cwd(), "public", "data", DATASET.files[key].name);
}

export async function loadNode(key: FileKey, tryUpstream = true): Promise<Loaded> {
  const f = DATASET.files[key];
  let note: string | undefined;
  if (tryUpstream) {
    try {
      const text = await fetchUpstream(f.upstream);
      if (sha256Text(text) === f.sha256) return { text, source: "upstream", url: f.upstream };
      note = `${f.name}: the UCI copy did not match the pinned hash today; using the mirror`;
    } catch (e) {
      note = `${f.name}: UCI archive not reachable (${e instanceof Error ? e.message : String(e)}); using the mirror`;
    }
  }
  const text = await readFile(mirrorPath(key), "utf8");
  return { text, source: "mirror", url: f.mirror, note };
}

export const sha256Text = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

export function nodeHooks(where: "server" | "cli", tryUpstream = true): EngineHooks {
  return {
    load: (key) => loadNode(key, tryUpstream),
    sha256: async (t) => sha256Text(t),
    environment: () => ({ runtime: `node ${process.versions.node}`, platform: `${process.platform}-${process.arch}`, cores: os.cpus()?.length || null, where }),
    pause: () => new Promise((r) => setImmediate(r)),
  };
}
