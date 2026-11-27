import { NextResponse } from "next/server";
import { allowPublic, badBody, readBody, tooLarge, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { latestDefault, serverRerun } from "@/lib/server/rerun";
import { claimById, DEFAULT_TOLERANCE } from "@/lib/rerun/benchmark";
import { validTolerance } from "@/lib/rerun/engine";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/*
 * POST {claimId, tolerance} runs one rerun job on this server and answers with the full report and its hash (stored under
 * that hash at /api/blobs/<hash>). 4 runs a minute per network, 60 per minute for the whole site.
 * GET answers the newest default job (claim k1, ±0.50 pp) for the dashboard, rerun at most every ten minutes.
 */
export async function POST(request: Request) {
  if (!(await allowPublic(getStore(), request, "rerun", 4, 60))) return tooMany();
  const body = await readBody<{ claimId?: unknown; tolerance?: unknown }>(request, 512);
  if (!body.ok) return body.tooLarge ? tooLarge() : badBody();
  const claimId = typeof body.value.claimId === "string" ? body.value.claimId : "";
  const tolerance = typeof body.value.tolerance === "number" ? body.value.tolerance : DEFAULT_TOLERANCE;
  if (!claimById(claimId)) return NextResponse.json({ error: "Pick one of the published claims (k1 … k11)." }, { status: 400 });
  if (!validTolerance(tolerance)) return NextResponse.json({ error: "Tolerance: 0 to 5 percentage points, two decimals at most." }, { status: 400 });
  const r = await serverRerun(claimId, tolerance);
  if (!r.ok) return NextResponse.json({ error: r.error, stage: r.stage, logs: r.logs }, { status: r.status, headers: { "cache-control": "no-store" } });
  return NextResponse.json({ report: r.report, hash: r.hash, stored: r.stored }, { headers: { "cache-control": "no-store" } });
}

export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "rerun-latest", 30, 1200))) return tooMany();
  const l = await latestDefault();
  if (!l) return NextResponse.json({ error: "No rerun has finished on this server yet." }, { status: 503, headers: { "cache-control": "no-store" } });
  return NextResponse.json({ report: l.report, hash: l.hash, at: l.at }, { headers: { "cache-control": "public, max-age=0, s-maxage=60, stale-while-revalidate=600" } });
}
