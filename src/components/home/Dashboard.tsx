import Link from "next/link";
import { CLAIMS } from "@/lib/rerun/benchmark";
import { STAGES, type Report } from "@/lib/rerun/engine";
import { Bars, Ring, Semi } from "@/components/viz/Viz";
import { ChipIcon, CoinIcon, DataIcon, FileIcon, GearIcon, GridIcon, ListIcon, TermIcon, UsersIcon } from "@/components/site/Icons";
import { LiveBlock, StageLoop } from "@/components/home/Live";

/*
 * The job dashboard in the reference's product-proof style. Every number comes from one real rerun report (run on this server,
 * time shown); nothing is sample data. `compact` is the hero crop (it bleeds off the right edge like the reference).
 */

const SIDE = [
  { label: "Dashboard", icon: GridIcon, href: "/jobs" },
  { label: "Rerun jobs", icon: TermIcon, href: "/run" },
  { label: "Reports", icon: FileIcon, href: "/report" },
  { label: "Bounties", icon: CoinIcon, href: "/jobs" },
  { label: "Runners", icon: UsersIcon, href: "/jobs" },
  { label: "Datasets", icon: DataIcon, href: "/method#data" },
  { label: "Claims", icon: ListIcon, href: "/run" },
  { label: "Environment", icon: ChipIcon, href: "/method#stages" },
];

export function stageTimes(r: Report) {
  const end: Record<string, number> = {};
  for (const l of r.logs) end[l.stage] = l.t;
  let prev = 0;
  return STAGES.map((s) => {
    const t = end[s] ?? prev;
    const d = Math.max(0, t - prev);
    prev = t;
    return { stage: s, ms: d };
  });
}

export function claimsWithin(r: Report, tol = r.compare.tolerance) {
  return CLAIMS.map((c) => {
    const got = r.run.allK.find((a) => a.k === c.k)!;
    const diff = got.accuracy - c.value;
    return { ...c, rerun: got.accuracy, diff, within: Math.abs(Math.round(diff * 1e6)) <= Math.round(tol * 1e6) };
  });
}

const pct = (v: number, d = 2) => `${v.toFixed(d)} %`;
const sign = (v: number, d = 3) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(d)}`;

export function Dashboard({ report, hash, compact = false }: { report: Report; hash: string; compact?: boolean }) {
  const r = report;
  const used = r.compare.tolerance > 0 ? Math.abs(r.compare.difference) / r.compare.tolerance : 0;
  const times = stageTimes(r);
  const total = times.reduce((a, b) => a + b.ms, 0) || 1;
  const all = claimsWithin(r);
  const nWithin = all.filter((a) => a.within).length;
  const perClass = r.run.perClass.map((p) => (p - 90) / 10);
  return (
    <div className="dash" data-draw="" data-testid={compact ? "hero-dash" : "proof-dash"}>
      <aside className="dash-side">
        <div className="mb-3 hidden px-2 text-[13px] font-semibold md:block">
          Fron<span className="text-acc">iq</span> <span className="font-normal text-faint">jobs</span>
        </div>
        {SIDE.slice(0, compact ? 6 : 8).map((s, i) => (
          <Link key={s.label} href={s.href} className={`it ${i === 0 ? "on" : ""}`} tabIndex={compact ? -1 : undefined}>
            <s.icon size={15} /> {s.label}
          </Link>
        ))}
        {!compact ? (
          <div className="mt-auto hidden pt-10 md:block">
            <span className="it">
              <GearIcon size={15} /> Settings
            </span>
          </div>
        ) : null}
      </aside>
      <div className="dash-main">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-[17px] font-semibold">Rerun job · claim {r.claim.id}</h3>
            <p className="text-[11.5px] text-muted">
              {r.claim.dataset.split(" (")[0]} · k-NN, k = {r.run.k} · finished {r.finishedAt.slice(0, 16).replace("T", " ")} UTC
            </p>
          </div>
          <LiveBlock />
        </div>
        <div className="tabs mt-3">
          <span className="t on">Current job</span>
          <span className="t">Stages</span>
          <span className="t">Evidence</span>
          {!compact ? <span className="t">Bounty</span> : null}
        </div>
        <div className={`mt-3 grid gap-3 ${compact ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1 sm:grid-cols-3"}`}>
          <div className="stat">
            <div className="min-w-0">
              <div className="lbl">Rerun test accuracy</div>
              <div className="val num" data-count={r.run.accuracy} data-dec="2" data-suf=" %">
                {pct(r.run.accuracy)}
              </div>
              <div className="sub">
                {r.run.correct.toLocaleString("en-US")} of {r.run.total.toLocaleString("en-US")} digits
              </div>
            </div>
            <Ring value={r.run.accuracy / 100} label={`${Math.round(r.run.accuracy)}%`} />
          </div>
          <div className="stat">
            <div className="min-w-0">
              <div className="lbl">Published claim</div>
              <div className="val num">{pct(r.claim.value)}</div>
              <div className="sub">difference {sign(r.compare.difference)} pp</div>
            </div>
            <Ring value={r.claim.value / 100} color="#3fd17f" label={`${Math.round(r.claim.value)}%`} />
          </div>
          {!compact ? (
            <div className="stat">
              <div className="min-w-0">
                <div className="lbl">Tolerance used</div>
                <div className="val num">{(used * 100).toFixed(1)} %</div>
                <div className="sub">of ±{r.compare.tolerance.toFixed(2)} pp</div>
              </div>
              <Ring value={used} color="#6c5cff" label={r.compare.verdict === "within" ? "OK" : "!"} />
            </div>
          ) : null}
        </div>
        <div className={`mt-3 grid gap-3 ${compact ? "grid-cols-1" : "grid-cols-1 lg:grid-cols-[1.05fr_1fr_0.95fr]"}`}>
          <div className="box">
            <div className="flex items-center justify-between">
              <h4>Per-digit accuracy</h4>
              <span className="text-[11px] text-faint">90–100 %</span>
            </div>
            <div className="mt-2 rounded-lg border border-[var(--line)] p-2">
              <div className="text-[11px] text-muted">Hardest digit</div>
              <div className="num text-[18px] font-semibold">
                {(() => {
                  const m = Math.min(...r.run.perClass);
                  return `${r.run.perClass.indexOf(m)} · ${m.toFixed(2)} %`;
                })()}
              </div>
            </div>
            <div className="mt-3">
              <Bars values={perClass} labels={r.run.perClass.map((_, i) => String(i))} height={compact ? 84 : 110} highlight={r.run.perClass.indexOf(Math.min(...r.run.perClass))} />
            </div>
          </div>
          {!compact ? (
            <>
              <div className="box">
                <div className="flex items-center justify-between">
                  <h4>Stages</h4>
                  <Link href="/run" className="text-[11px] text-faint hover:text-acc">
                    Run again
                  </Link>
                </div>
                <ul className="mt-2 grid gap-2">
                  {times.map((t) => (
                    <li key={t.stage} className="flex items-center gap-3 rounded-lg border border-[var(--line)] px-3 py-2">
                      <span className="grid h-7 w-7 place-items-center rounded-md bg-[var(--acc-soft)] text-acc">
                        <TermIcon size={13} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] capitalize">{t.stage === "data" ? "data fetch" : t.stage}</span>
                        <span className="block text-[10.5px] text-faint">{t.ms} ms · done</span>
                      </span>
                      <Ring value={Math.max(0.06, t.ms / total)} size={30} stroke={4} color={t.stage === "run" ? "var(--acc)" : "#3fd17f"} />
                    </li>
                  ))}
                </ul>
              </div>
              <div className="grid gap-3">
                <div className="box">
                  <h4>Verdict</h4>
                  <div className="mt-1 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] text-muted">Rerun vs claim</div>
                      <div className={`text-[17px] font-semibold ${r.compare.verdict === "within" ? "text-acc" : "text-[var(--warn)]"}`}>{r.compare.verdict === "within" ? "Within tolerance" : "Outside tolerance"}</div>
                      <div className="text-[10.5px] text-faint">±{r.compare.tolerance.toFixed(2)} pp</div>
                    </div>
                    <Semi value={1 - Math.min(1, used)} width={104} label={`${Math.round((1 - Math.min(1, used)) * 100)}%`} />
                  </div>
                </div>
                <div className="box">
                  <h4>All eleven published k</h4>
                  <div className="mt-1 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] text-muted">Within ±{r.compare.tolerance.toFixed(2)} pp</div>
                      <div className="num text-[17px] font-semibold">
                        {nWithin} of {all.length}
                      </div>
                      <div className="text-[10.5px] text-faint">same run, same code</div>
                    </div>
                    <Semi value={nWithin / all.length} width={104} label={`${Math.round((nWithin / all.length) * 100)}%`} />
                  </div>
                </div>
              </div>
            </>
          ) : (
            <StageLoop verdict={r.compare.verdict} />
          )}
        </div>
        {!compact ? (
          <div className="box mt-3 overflow-x-auto">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="tabs">
                <span className="t on">Published vs rerun</span>
                <span className="t">Evidence</span>
              </div>
              <span className="num text-[11px] text-faint">report {hash.slice(0, 10)}…{hash.slice(-6)}</span>
            </div>
            <table className="tbl mt-2 min-w-[560px]">
              <thead>
                <tr>
                  <th>Claim</th>
                  <th>k</th>
                  <th>Published</th>
                  <th>Rerun</th>
                  <th>Difference</th>
                  <th>Verdict ±{r.compare.tolerance.toFixed(2)}</th>
                </tr>
              </thead>
              <tbody className="num">
                {all.map((a) => (
                  <tr key={a.id}>
                    <td>{a.id}</td>
                    <td>{a.k}</td>
                    <td>{pct(a.value)}</td>
                    <td>{pct(a.rerun, 2)}</td>
                    <td>{sign(a.diff, 3)} pp</td>
                    <td>
                      <span className={`tag ${a.within ? "ok" : "warn"}`}>{a.within ? "Within" : "Outside"}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </div>
  );
}
