"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { CLAIMS, DEFAULT_TOLERANCE, MAX_TOLERANCE, claimById } from "@/lib/rerun/benchmark";
import { claimHashOf, makeSpec, reportHashOf, runJob, specHashOf, STAGES, validTolerance, RerunError, type LogLine, type Report, type StageName, type StageState } from "@/lib/rerun/engine";
import { browserHooks } from "@/lib/rerun/browser";
import { ReportView } from "@/components/run/ReportView";
import { CheckIcon, PlayIcon } from "@/components/site/Icons";
import { CopyChip } from "@/components/site/CaCopy";

/*
 * The rerun console: one job (claim + tolerance), run on the server (/api/rerun, stored by hash) and/or in this browser
 * (same code, the site's mirror of the data). When both ran, the two result hashes are compared: the second run.
 */

type Where = "server" | "browser";
type RunState = { stages: Record<StageName, StageState>; logs: LogLine[]; progress: number; report: Report | null; hash: string | null; error: string | null; busy: boolean; stored?: boolean };

const fresh = (): RunState => ({ stages: Object.fromEntries(STAGES.map((s) => [s, "waiting"])) as Record<StageName, StageState>, logs: [], progress: 0, report: null, hash: null, error: null, busy: false });

const LABEL: Record<StageName, string> = { environment: "Environment", data: "Data fetch", run: "Run", compare: "Compare", report: "Report" };

export function RunConsole() {
  const params = useSearchParams();
  const initial = claimById(params.get("claim") ?? "")?.id ?? "k1";
  const [claimId, setClaimId] = useState(initial);
  const [tol, setTol] = useState(String(DEFAULT_TOLERANCE));
  const [runs, setRuns] = useState<Record<Where, RunState>>({ server: fresh(), browser: fresh() });
  const [view, setView] = useState<Where>("server");
  const tolerance = Number(tol);
  const tolOk = validTolerance(tolerance);
  const claim = claimById(claimId)!;
  const patch = (w: Where, f: (s: RunState) => RunState) => setRuns((cur) => ({ ...cur, [w]: f(cur[w]) }));

  async function runServer() {
    patch("server", () => ({ ...fresh(), busy: true }));
    setView("server");
    // The server answers in one piece; the stage rows walk while it works so the console shows activity.
    let k = 0;
    const walk = setInterval(() => {
      if (k >= STAGES.length - 1) return;
      const from = STAGES[k];
      const to = STAGES[k + 1];
      k += 1;
      patch("server", (s) => (s.busy ? { ...s, stages: { ...s.stages, [from]: "done", [to]: "running" } } : s));
    }, 260);
    patch("server", (s) => ({ ...s, stages: { ...s.stages, environment: "running" } }));
    try {
      const res = await fetch("/api/rerun", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ claimId, tolerance }) });
      const body = (await res.json().catch(() => null)) as { report?: Report; hash?: string; stored?: boolean; error?: string; stage?: StageName; logs?: LogLine[] } | null;
      clearInterval(walk);
      if (!res.ok || !body?.report || !body.hash) {
        patch("server", (s) => ({ ...s, busy: false, error: body?.error ?? `The server answered ${res.status}.`, logs: body?.logs ?? s.logs, stages: body?.stage ? { ...s.stages, [body.stage]: "failed" } : s.stages }));
        return;
      }
      const rep = body.report;
      const hash = body.hash;
      patch("server", () => ({ stages: Object.fromEntries(STAGES.map((s) => [s, "done"])) as RunState["stages"], logs: rep.logs, progress: 1, report: rep, hash, error: null, busy: false, stored: body.stored }));
    } catch {
      clearInterval(walk);
      patch("server", (s) => ({ ...s, busy: false, error: "The server could not be reached. Run it in your browser instead." }));
    }
  }

  async function runBrowser() {
    patch("browser", () => ({ ...fresh(), busy: true }));
    setView("browser");
    try {
      const hooks = browserHooks();
      const rep = await runJob(claimId, tolerance, {
        ...hooks,
        onStage: (st, state) => patch("browser", (s) => ({ ...s, stages: { ...s.stages, [st]: state } })),
        onLog: (line) => patch("browser", (s) => ({ ...s, logs: [...s.logs, line] })),
        onProgress: (done, total) => patch("browser", (s) => ({ ...s, progress: done / total })),
      });
      const hash = reportHashOf(rep);
      patch("browser", (s) => ({ ...s, report: rep, hash, busy: false, progress: 1 }));
    } catch (e) {
      patch("browser", (s) => ({ ...s, busy: false, error: e instanceof RerunError ? e.message : e instanceof Error ? e.message : "The rerun failed." }));
    }
  }

  const a = runs.server.report;
  const b = runs.browser.report;
  const both = a && b && a.claim.id === b.claim.id;
  const cur = runs[view];

  return (
    <div className="wrap grid gap-6 pb-10">
      <div className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
        <div className="panel grid content-start gap-4 p-5" data-testid="job-form">
          <span className="pill w-fit">Job spec</span>
          <label className="field">
            <span>Claim (published in optdigits.names)</span>
            <select className="inp" value={claimId} onChange={(e) => setClaimId(e.target.value)} data-testid="claim-select">
              {CLAIMS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.id} · k = {c.k} · {c.value.toFixed(2)} %
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Tolerance (percentage points, 0 to {MAX_TOLERANCE})</span>
            <input className="inp num" inputMode="decimal" value={tol} onChange={(e) => setTol(e.target.value.trim())} data-testid="tolerance" />
          </label>
          {!tolOk ? <p className="note bad">Use 0 to {MAX_TOLERANCE}, at most two decimals.</p> : null}
          <table className="tbl text-[12px]">
            <tbody>
              <tr>
                <td className="text-muted">Claim hash</td>
                <td>
                  <CopyChip value={claimHashOf(claimId)} head={8} tail={4} />
                </td>
              </tr>
              <tr>
                <td className="text-muted">Spec hash</td>
                <td>{tolOk ? <CopyChip value={specHashOf(makeSpec(claimId, tolerance))} head={8} tail={4} /> : "—"}</td>
              </tr>
              <tr>
                <td className="text-muted">Published</td>
                <td className="num">
                  {claim.value.toFixed(2)} % · k = {claim.k}
                </td>
              </tr>
            </tbody>
          </table>
          <div className="grid gap-2">
            <button type="button" className="btn btn-acc" disabled={!tolOk || runs.server.busy} onClick={runServer} data-testid="run-server">
              {runs.server.busy ? <span className="spinner" /> : <PlayIcon size={15} />} Run on the server
            </button>
            <button type="button" className="btn btn-out" disabled={!tolOk || runs.browser.busy} onClick={runBrowser} data-testid="run-browser">
              {runs.browser.busy ? <span className="spinner" /> : <PlayIcon size={15} />} Second run in this browser
            </button>
          </div>
          <p className="text-[12px] text-faint">No wallet, no token. The server run is stored by its hash so a runner can submit it on the job board.</p>
        </div>

        <div className="panel min-w-0 p-5" data-testid="console">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="tabs">
              {(["server", "browser"] as Where[]).map((w) => (
                <button key={w} type="button" className={`t ${view === w ? "on" : ""}`} onClick={() => setView(w)}>
                  {w === "server" ? "Server run" : "Browser run"} {runs[w].report ? <CheckIcon size={11} /> : null}
                </button>
              ))}
            </div>
            {cur.busy ? <span className="tag caret">running</span> : cur.report ? <span className="tag ok">finished in {cur.report.run.ms} ms of compute</span> : <span className="tag">idle</span>}
          </div>
          <div className="mt-4 rounded-xl border border-[var(--line)]">
            {STAGES.map((s, k) => (
              <div key={s} className="stage" data-state={cur.stages[s]} data-testid={`stage-${s}`}>
                <span className="s">{cur.stages[s] === "done" ? <CheckIcon size={12} /> : cur.stages[s] === "running" ? <span className="spinner" /> : k + 1}</span>
                <span className="min-w-0">
                  <span className="block text-[14px]">{LABEL[s]}</span>
                  <span className="block truncate text-[11.5px] text-faint">{cur.logs.filter((l) => l.stage === s).slice(-1)[0]?.msg ?? "waiting"}</span>
                </span>
                <span className="text-[11.5px] capitalize text-muted">{cur.stages[s]}</span>
              </div>
            ))}
          </div>
          <div className="progress mt-4">
            <i style={{ width: `${Math.round(cur.progress * 100)}%` }} />
          </div>
          {cur.error ? <p className="note bad mt-4" data-testid="run-error">{cur.error}</p> : null}
          <div className="logs mt-4" aria-live="polite">
            {cur.logs.length === 0 ? <span className="t caret">waiting for a run</span> : null}
            {cur.logs.map((l, k) => (
              <div key={k}>
                <span className="t">+{l.t}ms</span> <span className={l.level}>{l.msg}</span>
              </div>
            ))}
          </div>
          {view === "server" && cur.hash ? (
            <p className="mt-3 text-[12.5px] text-muted">
              {cur.stored ? "Stored at " : "Not stored (the store refused it): "}
              <Link className="text-acc" href={`/report?hash=${cur.hash}`}>
                /report?hash={cur.hash.slice(0, 10)}…
              </Link>
            </p>
          ) : null}
        </div>
      </div>

      {both ? (
        <div className={`note ${a.resultHash === b.resultHash ? "ok" : "bad"}`} data-testid="second-run">
          {a.resultHash === b.resultHash
            ? `Second run agrees: the server and this browser produced the same result hash ${a.resultHash.slice(0, 14)}… (${a.environment.runtime} vs ${b.environment.runtime}).`
            : `The two runs DISAGREE: server ${a.resultHash.slice(0, 14)}…, browser ${b.resultHash.slice(0, 14)}…. Check the logs of both.`}
        </div>
      ) : null}

      {cur.report && cur.hash ? <ReportView report={cur.report} hash={cur.hash} /> : null}
    </div>
  );
}
