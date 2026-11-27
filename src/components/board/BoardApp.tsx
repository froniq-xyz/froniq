"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CHAIN, explorerAddress } from "@/config/brand";
import { CONTRACTS, boardLive } from "@/config/contracts";
import { USDG } from "@/config/dex";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { CLAIMS, DEFAULT_TOLERANCE, claimById } from "@/lib/rerun/benchmark";
import { makeSpec, reportHashOf, runJob, specHashOf, validTolerance, type Report } from "@/lib/rerun/engine";
import { browserHooks } from "@/lib/rerun/browser";
import { OUTCOME, POST_BITS, STEP_BITS, VERDICT, namesOf, type StepName } from "@/lib/board/bits";
import { fmt } from "@/lib/board/practice";
import { Ring } from "@/components/viz/Viz";
import { CopyChip } from "@/components/site/CaCopy";
import { CoinIcon, FileIcon, GridIcon, PlayIcon, RefreshIcon, TermIcon, UsersIcon } from "@/components/site/Icons";
import { useBoard, type JobView, type Mode, type PostForm, type Role } from "@/components/board/useBoard";

/*
 * The job board: an operations dashboard over FroniqJobBoard (or its practice twin). Funders post USDG bounties for one claim,
 * runners claim and submit a real rerun (server run), a second runner confirms with an independent run in its own browser,
 * then the funder accepts or the clock releases / refunds. Every step is checked against the contract's reason bits first.
 */

const STEPS_FOR: Record<Role, StepName[]> = {
  funder: ["accept", "cancel"],
  runner: ["claim", "submit", "unclaim"],
  confirmer: ["confirm"],
};
const CLOCK_STEPS: StepName[] = ["release", "settle", "expire", "lapse"];

const LABEL: Record<StepName, string> = {
  claim: "Claim job",
  unclaim: "Give back",
  submit: "Rerun on the server + submit",
  confirm: "Rerun in this browser + confirm",
  accept: "Accept (pay now)",
  release: "Release",
  settle: "Settle contested",
  cancel: "Cancel (refund)",
  expire: "Expire (refund)",
  lapse: "Lapse the claim",
};

const usd = (v: bigint) => `${fmt(v)} USDG`;
const short = (a: string) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "—");
const pp = (scaled: number) => (scaled / 1e6).toFixed(2);

function when(t: number, now: number) {
  if (!t) return "—";
  const d = t - now;
  const a = Math.abs(d);
  const s = a < 3600 ? `${Math.round(a / 60)} min` : a < 172800 ? `${(a / 3600).toFixed(1)} h` : `${(a / 86400).toFixed(1)} d`;
  return d >= 0 ? `in ${s}` : `${s} ago`;
}

function deadline(j: JobView) {
  switch (j.status) {
    case "Open":
      return { label: "open until", t: j.openUntil };
    case "Claimed":
      return { label: "run by", t: j.runBy };
    case "Submitted":
      return j.confirmBps > 0 ? { label: "confirm by", t: j.confirmBy } : { label: "review until", t: j.reviewBy };
    case "Confirmed":
    case "Contested":
      return { label: "review until", t: j.reviewBy };
    default:
      return { label: "closed", t: j.closedAt };
  }
}

const STATUS_TAG: Record<string, string> = { Open: "", Claimed: "warn", Submitted: "warn", Confirmed: "ok", Contested: "bad", Paid: "ok", Refunded: "", Cancelled: "" };

export function BoardApp() {
  const wallet = useWallet();
  const { open: openWallet } = useWalletModal();
  const [mode, setMode] = useState<Mode>("practice");
  const [role, setRole] = useState<Role>("funder");
  const b = useBoard(mode, role);
  const [sel, setSel] = useState<number | null>(null);
  const job = b.jobs.find((j) => j.id === sel) ?? b.jobs[0] ?? null;
  const live = boardLive();

  return (
    <div className="wrap pb-10">
      <div className="dash !grid-cols-1 md:!grid-cols-[196px_minmax(0,1fr)]">
        <aside className="dash-side">
          <div className="mb-3 hidden px-2 text-[13px] font-semibold md:block">
            Fron<span className="text-acc">iq</span> <span className="font-normal text-faint">board</span>
          </div>
          <span className="it on">
            <GridIcon size={15} /> Job board
          </span>
          <Link href="/run" className="it">
            <TermIcon size={15} /> Rerun jobs
          </Link>
          <Link href="/report" className="it">
            <FileIcon size={15} /> Reports
          </Link>
          <Link href="/method#contract" className="it">
            <CoinIcon size={15} /> Bounty rules
          </Link>
        </aside>
        <div className="dash-main min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="tabs" role="tablist" aria-label="Board">
              <button type="button" role="tab" aria-selected={mode === "practice"} className={`t ${mode === "practice" ? "on" : ""}`} onClick={() => setMode("practice")} data-testid="mode-practice">
                Practice board
              </button>
              <button type="button" role="tab" aria-selected={mode === "chain"} className={`t ${mode === "chain" ? "on" : ""}`} onClick={() => setMode("chain")} data-testid="mode-chain">
                {CHAIN.name} {live ? "" : "(not deployed)"}
              </button>
            </div>
            {mode === "practice" ? (
              <div className="tabs" aria-label="Practice wallet">
                {(["funder", "runner", "confirmer"] as Role[]).map((r) => (
                  <button key={r} type="button" className={`t ${role === r ? "on" : ""}`} onClick={() => setRole(r)} data-testid={`role-${r}`}>
                    <UsersIcon size={12} /> &nbsp;{r}
                  </button>
                ))}
              </div>
            ) : wallet.address ? (
              <span className="tag ok num">{short(wallet.address)}</span>
            ) : (
              <button type="button" className="btn btn-acc btn-sm" onClick={openWallet}>
                Connect wallet
              </button>
            )}
          </div>

          {mode === "practice" ? (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px] text-muted" data-testid="practice-bar">
              <span className="tag warn">Practice · play USDG · this browser only</span>
              <span className="num">clock {new Date(b.now * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC</span>
              {[
                ["+1 h", 3600],
                ["+1 day", 86400],
                ["+3 days", 3 * 86400],
              ].map(([l, s]) => (
                <button key={l} type="button" className="rq-btn" onClick={() => b.advance(s as number)} data-testid={`clock-${l}`}>
                  {l}
                </button>
              ))}
              <button type="button" className="rq-btn" onClick={b.reset}>
                <RefreshIcon size={12} /> reset
              </button>
            </div>
          ) : !live ? (
            <p className="note warn mt-3" data-testid="not-deployed">
              FroniqJobBoard is not deployed on {CHAIN.name} yet. The practice board runs the same rules; the owner deploys the contract and its address appears here.
            </p>
          ) : (
            <p className="mt-3 text-[12px] text-muted">
              Board{" "}
              <a className="text-acc" href={explorerAddress(CONTRACTS.board)} target="_blank" rel="noreferrer">
                {short(CONTRACTS.board)}
              </a>{" "}
              · token USDG {short(USDG.address)} · fee {b.feeBps ?? "…"} bps · every step is signed in your wallet
            </p>
          )}

          <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4" data-draw="">
            <div className="stat">
              <div className="min-w-0">
                <div className="lbl">Open jobs</div>
                <div className="val num">{b.stats.open}</div>
                <div className="sub">of {b.stats.total} posted</div>
              </div>
              <Ring value={b.stats.total ? b.stats.open / b.stats.total : 0} size={40} />
            </div>
            <div className="stat">
              <div className="min-w-0">
                <div className="lbl">In escrow</div>
                <div className="val num">{fmt(b.stats.escrow)}</div>
                <div className="sub">USDG</div>
              </div>
            </div>
            <div className="stat">
              <div className="min-w-0">
                <div className="lbl">Reports within tolerance</div>
                <div className="val num">
                  {b.stats.within} / {b.stats.reported}
                </div>
                <div className="sub">verdict computed by the contract</div>
              </div>
              <Ring value={b.stats.reported ? b.stats.within / b.stats.reported : 0} size={40} color="#3fd17f" />
            </div>
            <div className="stat">
              <div className="min-w-0">
                <div className="lbl">Your credit</div>
                <div className="val num" data-testid="credit">
                  {fmt(b.credit)}
                </div>
                <div className="sub">{b.balance !== null ? `wallet ${fmt(b.balance)} USDG` : "USDG"}</div>
              </div>
              <button type="button" className="btn btn-out btn-sm" disabled={b.credit === 0n || !!b.busy || (mode === "chain" && !wallet.address)} onClick={b.withdraw} data-testid="withdraw">
                Withdraw
              </button>
            </div>
          </div>

          {b.error ? (
            <p className="note bad mt-3" data-testid="board-error">
              {b.error}
            </p>
          ) : null}
          {b.notice ? (
            <p className="note ok mt-3" data-testid="board-notice">
              {b.notice}
            </p>
          ) : null}

          <div className="mt-3 grid gap-3 xl:grid-cols-[340px_minmax(0,1fr)]">
            <PostCard board={b} mode={mode} role={role} />
            <div className="box min-w-0 overflow-x-auto">
              <div className="flex items-center justify-between">
                <h4>Jobs</h4>
                {mode === "chain" ? (
                  <button type="button" className="rq-btn" onClick={b.refresh}>
                    <RefreshIcon size={12} /> refresh
                  </button>
                ) : null}
              </div>
              {b.jobs.length === 0 ? (
                <p className="mt-3 text-[13px] text-muted">No jobs yet. {mode === "practice" ? "Post one as the funder." : ""}</p>
              ) : (
                <table className="tbl mt-2 min-w-[620px]" data-testid="jobs-table">
                  <thead>
                    <tr>
                      <th>Job</th>
                      <th>Claim</th>
                      <th>Bounty</th>
                      <th>Status</th>
                      <th>Verdict</th>
                      <th>Deadline</th>
                    </tr>
                  </thead>
                  <tbody>
                    {b.jobs.map((j) => {
                      const d = deadline(j);
                      return (
                        <tr key={j.id} className={`cursor-pointer ${job?.id === j.id ? "bg-[var(--acc-soft)]" : ""}`} onClick={() => setSel(j.id)} data-testid={`job-row-${j.id}`}>
                          <td className="num">#{j.id}</td>
                          <td className="num">
                            {j.claimId ?? "other"} · {pp(j.claimValue)} %
                          </td>
                          <td className="num">{fmt(j.bounty)}</td>
                          <td>
                            <span className={`tag ${STATUS_TAG[j.status] ?? ""}`}>{j.status}</span>
                          </td>
                          <td className="text-[12px]">{VERDICT[j.runnerVerdict]}</td>
                          <td className="num text-[12px] text-muted">
                            {d.label} {when(d.t, b.now)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {job ? <JobPanel key={`${mode}-${job.id}`} job={job} board={b} mode={mode} role={role} /> : null}
        </div>
      </div>
    </div>
  );
}

type Board = ReturnType<typeof useBoard>;

function PostCard({ board: b, mode, role }: { board: Board; mode: Mode; role: Role }) {
  const wallet = useWallet();
  const [f, setF] = useState<PostForm>({ claimId: "k1", bounty: "25", tolerance: String(DEFAULT_TOLERANCE), openDays: 7, runHours: 24, reviewDays: 3, confirmPct: 10, confirmDays: 2 });
  const [bits, setBits] = useState<bigint>(0n);
  const tolOk = validTolerance(Number(f.tolerance));
  const specHash = tolOk ? specHashOf(makeSpec(f.claimId, Number(f.tolerance))) : "";
  const canPost = mode === "practice" ? role === "funder" : boardLive() && !!wallet.address;
  useEffect(() => {
    let dead = false;
    if (!tolOk) return;
    b.checkPostNow(f, specHash)
      .then((r) => !dead && setBits(r.bits))
      .catch(() => !dead && setBits(0n));
    return () => {
      dead = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f, specHash, mode, role, b.stats.total]);
  const set = (k: keyof PostForm, v: string | number) => setF((cur) => ({ ...cur, [k]: v }));
  const reasons = namesOf(bits, POST_BITS);
  return (
    <form
      className="box grid content-start gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        b.post(f, specHash);
      }}
      data-testid="post-form"
    >
      <h4>Post a bounty</h4>
      <label className="field">
        <span>Claim to rerun</span>
        <select className="inp" value={f.claimId} onChange={(e) => set("claimId", e.target.value)} data-testid="post-claim">
          {CLAIMS.map((c) => (
            <option key={c.id} value={c.id}>
              {c.id} · k = {c.k} · {c.value.toFixed(2)} %
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="field">
          <span>Bounty (USDG)</span>
          <input className="inp num" inputMode="decimal" value={f.bounty} onChange={(e) => set("bounty", e.target.value.trim())} data-testid="post-bounty" />
        </label>
        <label className="field">
          <span>Tolerance (pp)</span>
          <input className="inp num" inputMode="decimal" value={f.tolerance} onChange={(e) => set("tolerance", e.target.value.trim())} />
        </label>
        <label className="field">
          <span>Open (days)</span>
          <input className="inp num" type="number" min={1} max={90} value={f.openDays} onChange={(e) => set("openDays", Number(e.target.value))} />
        </label>
        <label className="field">
          <span>Run window (hours)</span>
          <input className="inp num" type="number" min={1} max={720} value={f.runHours} onChange={(e) => set("runHours", Number(e.target.value))} />
        </label>
        <label className="field">
          <span>Second run share (%)</span>
          <select className="inp" value={f.confirmPct} onChange={(e) => set("confirmPct", Number(e.target.value))} data-testid="post-confirm">
            <option value={0}>none</option>
            <option value={10}>10 %</option>
            <option value={20}>20 %</option>
            <option value={30}>30 %</option>
          </select>
        </label>
        <label className="field">
          <span>Review (days)</span>
          <input className="inp num" type="number" min={1} max={14} value={f.reviewDays} onChange={(e) => set("reviewDays", Number(e.target.value))} />
        </label>
      </div>
      <p className="text-[11.5px] text-faint">
        Spec {specHash ? `${specHash.slice(0, 10)}…` : "—"} pins code froniq-knn 1.0.0 and both data hashes. Platform fee {b.feeBps ?? "…"} bps, taken only when a runner is paid. Designated runner: Concept on the practice board.
      </p>
      {reasons.length && canPost ? (
        <ul className="note warn grid gap-1 text-[12px]" data-testid="post-bits">
          {reasons.map((w) => (
            <li key={w.key}>
              <b>{w.label}</b> — {w.help}
            </li>
          ))}
        </ul>
      ) : null}
      <button type="submit" className="btn btn-acc" disabled={!canPost || !tolOk || !!b.busy || reasons.length > 0} data-testid="post-go">
        {b.busy === "post" ? <span className="spinner" /> : <CoinIcon size={15} />} {mode === "practice" && role !== "funder" ? "Switch to the funder to post" : "Escrow and post"}
      </button>
    </form>
  );
}

function JobPanel({ job: j, board: b, mode, role }: { job: JobView; board: Board; mode: Mode; role: Role }) {
  const [checks, setChecks] = useState<Partial<Record<StepName, bigint>>>({});
  const [running, setRunning] = useState<string | null>(null);
  const [lastReport, setLastReport] = useState<{ report: Report; hash: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const steps = useMemo(() => (mode === "practice" ? [...STEPS_FOR[role], ...CLOCK_STEPS] : ([...STEPS_FOR.funder, ...STEPS_FOR.runner, ...STEPS_FOR.confirmer, ...CLOCK_STEPS] as StepName[])), [mode, role]);
  const claim = j.claimId ? claimById(j.claimId) : null;
  const tolerance = j.tolerance / 1e6;
  const specOk = j.claimId ? j.specHash.toLowerCase() === specHashOf(makeSpec(j.claimId, tolerance)).toLowerCase() : false;

  useEffect(() => {
    let dead = false;
    (async () => {
      const out: Partial<Record<StepName, bigint>> = {};
      for (const s of steps) out[s] = await b.stepBits(j, s);
      if (!dead) setChecks(out);
    })();
    return () => {
      dead = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [j.status, j.id, steps, b.now - (b.now % 30), b.me]);

  async function doStep(s: StepName) {
    setErr(null);
    if (s !== "submit" && s !== "confirm") return b.act(j, s);
    if (!claim || !specOk) {
      setErr("This job's spec is not benchmark #1: there is no runner for it on this site (Concept).");
      return;
    }
    try {
      let report: Report;
      let hash: string;
      if (s === "submit") {
        setRunning("Rerunning on the server…");
        const res = await fetch("/api/rerun", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ claimId: claim.id, tolerance }) });
        const body = (await res.json()) as { report?: Report; hash?: string; error?: string };
        if (!res.ok || !body.report || !body.hash) throw new Error(body.error ?? `Rerun failed (${res.status}).`);
        report = body.report;
        hash = body.hash;
      } else {
        setRunning("Rerunning in this browser (independent second run)…");
        report = await runJob(claim.id, tolerance, browserHooks());
        hash = reportHashOf(report);
        // keep a copy in the store so the funder can open the confirmer's report by hash
        await fetch("/api/blobs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ data: report }) }).catch(() => null);
      }
      setLastReport({ report, hash });
      setRunning(null);
      await b.act(j, s, { reportHash: hash, value: report.run.scaled, ran: true });
    } catch (e) {
      setRunning(null);
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  const d = deadline(j);
  return (
    <div className="box mt-3" data-testid="job-panel">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className="!text-[17px]">
            Job #{j.id} · claim {j.claimId ?? "not benchmark #1"} {claim ? `(k = ${claim.k}, ${claim.value.toFixed(2)} %)` : ""}
          </h4>
          <p className="mt-1 text-[12px] text-muted">
            Bounty {usd(j.bounty)} · tolerance ±{tolerance.toFixed(2)} pp · second run {j.confirmBps ? `${j.confirmBps / 100} % share` : "not asked"} · fee {j.feeBps} bps · {d.label} {when(d.t, b.now)}
            {j.lapses ? ` · ${j.lapses} lapsed claim(s)` : ""}
          </p>
        </div>
        <span className={`tag ${STATUS_TAG[j.status] ?? ""}`} data-testid="job-status">
          {j.status}
        </span>
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        <div className="rounded-lg border border-[var(--line)] p-3 text-[12px]">
          <div className="text-faint">Funder</div>
          <div className="num">{short(j.funder)}</div>
          <div className="mt-2 text-faint">Spec</div>
          <div>{specOk ? <span className="tag ok">benchmark #1 spec</span> : <span className="tag warn">unknown spec</span>}</div>
        </div>
        <div className="rounded-lg border border-[var(--line)] p-3 text-[12px]">
          <div className="text-faint">Runner</div>
          <div className="num">{short(j.runner)}</div>
          <div className="mt-2 text-faint">Report · value · verdict</div>
          {j.reportHash && !/^0x0+$/.test(j.reportHash) ? (
            <div className="grid gap-1">
              <Link className="text-acc" href={`/report?hash=${j.reportHash}`}>
                {j.reportHash.slice(0, 12)}…
              </Link>
              <span className="num">
                {pp(j.runnerValue)} % · {VERDICT[j.runnerVerdict]}
              </span>
            </div>
          ) : (
            <div>—</div>
          )}
        </div>
        <div className="rounded-lg border border-[var(--line)] p-3 text-[12px]">
          <div className="text-faint">Second runner</div>
          <div className="num">{short(j.confirmer)}</div>
          <div className="mt-2 text-faint">Report · value · verdict</div>
          {j.confirmReportHash && !/^0x0+$/.test(j.confirmReportHash) ? (
            <div className="grid gap-1">
              <Link className="text-acc" href={`/report?hash=${j.confirmReportHash}`}>
                {j.confirmReportHash.slice(0, 12)}…
              </Link>
              <span className="num">
                {pp(j.confirmValue)} % · {VERDICT[j.confirmVerdict]}
              </span>
            </div>
          ) : (
            <div>—</div>
          )}
        </div>
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3" data-testid="job-steps">
        {steps.map((s) => {
          const bits = checks[s];
          const ok = bits === 0n;
          const why = bits && bits > 0n ? namesOf(bits, STEP_BITS).map((w) => w.label).join(", ") : bits === -1n ? "connect a wallet" : "";
          return (
            <div key={s} className="flex items-center justify-between gap-2 rounded-lg border border-[var(--line)] px-3 py-2">
              <div className="min-w-0">
                <div className="text-[13px]">{LABEL[s]}</div>
                <div className={`truncate text-[11px] ${ok ? "text-acc" : "text-faint"}`}>{ok ? "allowed now" : why || "checking…"}</div>
              </div>
              <button type="button" className={`btn btn-sm ${ok ? "btn-acc" : "btn-out"}`} disabled={!ok || !!b.busy || !!running} onClick={() => doStep(s)} data-testid={`step-${s}`}>
                {b.busy === s ? <span className="spinner" /> : <PlayIcon size={12} />}
              </button>
            </div>
          );
        })}
      </div>
      {running ? (
        <p className="note mt-3">
          <span className="spinner" /> {running}
        </p>
      ) : null}
      {err ? <p className="note bad mt-3">{err}</p> : null}
      {lastReport ? (
        <p className="mt-3 text-[12px] text-muted">
          Last rerun from this page: {lastReport.report.compare.rerun.toFixed(4)} % ({lastReport.report.compare.verdict}), report <CopyChip value={lastReport.hash} head={10} tail={4} />, result {lastReport.report.resultHash.slice(0, 12)}…
        </p>
      ) : null}
      {j.status === "Paid" || j.status === "Refunded" || j.status === "Cancelled" ? (
        <p className="mt-3 text-[12px] text-muted">Closed: {mode === "practice" ? OUTCOME[(j as JobView & { outcome?: number }).outcome ?? 0] ?? j.status : j.status}. Credits are withdrawn from the card above.</p>
      ) : null}
    </div>
  );
}
