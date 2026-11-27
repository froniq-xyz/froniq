import "server-only";
import { DEFAULT_TOLERANCE } from "@/lib/rerun/benchmark";
import { reportHashOf, runJob, RerunError, type Report } from "@/lib/rerun/engine";
import { nodeHooks } from "@/lib/rerun/node";
import { canonical } from "@/lib/rerun/canonical";
import { putBlob, BLOB_MAX } from "@/lib/server/blobs";

/*
 * Server reruns. One rerun at a time per instance (each takes about half a second of CPU), at most QUEUE waiting; the rest
 * get "busy". Every finished report is stored under its hash in the blob store so a runner can submit that hash on chain and
 * anyone can fetch the report by it. The newest default job (claim k1, ±0.50 pp) is kept for the home dashboard.
 */

const QUEUE = 3;
let chain: Promise<unknown> = Promise.resolve();
let waiting = 0;
let latest: { at: number; report: Report; hash: string } | null = null;

export type RerunAnswer = { ok: true; report: Report; hash: string; stored: boolean } | { ok: false; status: number; error: string; stage?: string; logs?: unknown };

export async function serverRerun(claimId: string, tolerance: number): Promise<RerunAnswer> {
  if (waiting >= QUEUE) return { ok: false, status: 503, error: "The runner is busy. Try again in a few seconds, or run it in your browser." };
  waiting++;
  const job = chain.then(async (): Promise<RerunAnswer> => {
    try {
      const report = await runJob(claimId, tolerance, nodeHooks("server"));
      const text = canonical(report);
      const hash = reportHashOf(report);
      const stored = text.length <= BLOB_MAX ? await putBlob(text, hash).catch(() => false) : false;
      if (claimId === "k1" && tolerance === DEFAULT_TOLERANCE) latest = { at: Date.now(), report, hash };
      return { ok: true, report, hash, stored };
    } catch (e) {
      if (e instanceof RerunError) return { ok: false, status: 422, error: e.message, stage: e.stage, logs: e.logs };
      return { ok: false, status: 500, error: "The rerun failed unexpectedly." };
    }
  });
  chain = job.catch(() => null).finally(() => {
    waiting--;
  });
  return job;
}

/** The newest default report, rerun when older than ten minutes. */
export async function latestDefault(): Promise<{ report: Report; hash: string; at: number } | null> {
  if (latest && Date.now() - latest.at < 10 * 60_000) return latest;
  const r = await serverRerun("k1", DEFAULT_TOLERANCE);
  void r;
  return latest;
}
