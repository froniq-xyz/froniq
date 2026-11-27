import Link from "next/link";
import type { Metadata } from "next";
import { BRAND, CHAIN } from "@/config/brand";
import { boardLive } from "@/config/contracts";
import { USDG } from "@/config/dex";
import { CaBox } from "@/components/site/CaCopy";
import { ArrowRight, CheckIcon, CoinIcon, DataIcon, FileIcon, HashIcon, ScaleIcon, TermIcon, UsersIcon } from "@/components/site/Icons";
import { Dashboard, claimsWithin } from "@/components/home/Dashboard";
import { Faq } from "@/components/home/Live";
import { Ring, Semi } from "@/components/viz/Viz";
import { JsonLd } from "@/components/JsonLd";
import { DATASET, PROTOCOL_NOTE } from "@/lib/rerun/benchmark";
import { latestDefault } from "@/lib/server/rerun";
import { FAQ } from "@/lib/faq";
import { appLd, faqLd, pageMeta, HOME_DESCRIPTION, HOME_TITLE } from "@/lib/seo";

export const metadata: Metadata = pageMeta({ path: "/", title: HOME_TITLE, description: HOME_DESCRIPTION });
// The dashboard shows a real rerun made on this server; it is redone at most every ten minutes.
export const revalidate = 600;

const I = (i: number) => ({ "--i": i }) as React.CSSProperties;

function SecHead({ pill, title, lead }: { pill: string; title: React.ReactNode; lead?: React.ReactNode }) {
  return (
    <div className="center mx-auto max-w-[760px]" data-reveal="">
      <span className="pill">{pill}</span>
      <h2 className="h-sec grad">{title}</h2>
      {lead ? <p className="lead">{lead}</p> : null}
    </div>
  );
}

export default async function Home() {
  const latest = await latestDefault();
  if (!latest) {
    return (
      <div className="wrap py-32">
        <p className="note bad">The rerun on this server did not finish. Open /run to run it in your browser.</p>
      </div>
    );
  }
  const { report: r, hash } = latest;
  const claims = claimsWithin(r);
  const cards = ["k1", "k3", "k5", "k2"].map((id) => claims.find((c) => c.id === id)!);
  const log = (stage: string) => r.logs.filter((l) => l.stage === stage);
  return (
    <>
      <JsonLd data={[appLd, faqLd(FAQ)]} />

      {/* ------------------------------------------------------------------ hero */}
      <section className="relative overflow-hidden pb-6 pt-14 sm:pt-20" data-testid="hero">
        <div className="glow-tl" aria-hidden="true" />
        <div className="wrap relative grid items-center gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
          <div className="hero-in min-w-0">
            <div className="flex flex-wrap items-center gap-2" style={I(0)}>
              <span className="inline-flex items-center gap-2 rounded-lg border border-[var(--line-2)] px-3 py-1.5 text-[12.5px]">
                <b className="font-semibold">Benchmark #1</b> reruns live
              </span>
              <span className="tag solid num">optdigits · k-NN</span>
            </div>
            <h1 className="grad-x mt-6 text-[clamp(38px,5.4vw,64px)] leading-[1.04]" style={I(1)}>
              {BRAND.slogan}
            </h1>
            <p className="mt-5 max-w-[560px] text-[15.5px] text-muted" style={I(2)}>
              {BRAND.tagline} Pick one number from a paper, rerun it with pinned code and data, and get a report: the claim, the rerun result, the difference, the tolerance, the verdict and every log line.
            </p>
            <div className="mt-8 flex flex-wrap gap-3" style={I(3)}>
              <Link href="/run" className="btn btn-acc" data-testid="hero-run">
                Rerun a claim
              </Link>
              <Link href="/jobs" className="btn btn-out">
                <CoinIcon size={16} /> Post a bounty
              </Link>
            </div>
            <div className="mt-8 max-w-[460px]" style={I(4)}>
              <CaBox testid="hero-ca" />
            </div>
          </div>
          <div className="relative min-w-0 lg:-mr-[calc(var(--gutter)+120px)]">
            <div className="breathe pointer-events-none absolute -inset-10 rounded-[40px] bg-[radial-gradient(closest-side,rgba(31,184,98,0.25),transparent)]" aria-hidden="true" />
            <div className="hero-dash relative">
              <Dashboard report={r} hash={hash} compact />
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ how it works */}
      <section className="sec" id="how">
        <div className="wrap">
          <SecHead pill="How it works" title="From a published number to a report" lead="One claim, one job, five stages. Here is exactly what happens." />
          <div className="steps mt-14" data-testid="steps">
            {[
              { n: "Step 01", t: "Pick one claim", d: "Choose a number from a paper (today: one of eleven published k-NN accuracies) and the tolerance you accept." },
              { n: "Step 02", t: "Rerun it", d: "Environment, data fetch with a pinned sha256, run, compare. The code is deterministic, so honest reruns agree." },
              { n: "Step 03", t: "Publish the report", d: "Claim, rerun result, difference, verdict and logs, stored by hash. Anchor that hash on Robinhood Chain with a bounty." },
            ].map((s) => (
              <div key={s.n} className="st">
                <span className="text-[12px] uppercase tracking-wider text-faint">{s.n}</span>
                <div>
                  <h3 className="text-[20px]">{s.t}</h3>
                  <p className="mt-2 max-w-[300px] text-[13.5px] text-muted">{s.d}</p>
                </div>
              </div>
            ))}
            <span className="line" aria-hidden="true">
              <i style={{ "--fill": 0.36 } as React.CSSProperties} />
            </span>
            <span className="dot on" style={{ position: "absolute", left: "33.3%", bottom: -5 }} aria-hidden="true" />
            <span className="dot" style={{ position: "absolute", left: "66.6%", bottom: -5 }} aria-hidden="true" />
            <span className="dot" style={{ position: "absolute", right: 0, bottom: -5 }} aria-hidden="true" />
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ product proof */}
      <section className="sec" id="proof">
        <div className="wrap">
          <SecHead pill="Product proof" title={<>Everything a rerun needs, on one dashboard</>} lead={`This is a real job, run on this server at ${r.finishedAt.slice(11, 16)} UTC on ${r.finishedAt.slice(0, 10)}. Nothing on it is sample data.`} />
          <div className="mt-12" data-reveal="">
            <Dashboard report={r} hash={hash} />
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { i: TermIcon, t: "Five stages", d: "Environment, data fetch, run, compare, report — each with its own log lines and time." },
              { i: HashIcon, t: "Pinned data", d: "Each file must hash to the sha256 recorded in the job spec, or the job stops." },
              { i: ScaleIcon, t: "Verdict by rule", d: "|rerun − claim| ≤ tolerance. The same rule runs in the browser and in the contract." },
              { i: FileIcon, t: "Report by hash", d: "The canonical report is stored under its keccak256, the hash a runner submits on chain." },
            ].map((f, k) => (
              <div key={f.t} className={`card ${k === 0 ? "glow" : ""}`}>
                <span className="ic ghost">
                  <f.i size={18} />
                </span>
                <h3 className="mt-3 text-[17px]">{f.t}</h3>
                <p className="mt-1.5 text-[13px] text-muted">{f.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ claims (the reference's plan cards) */}
      <section className="sec" id="claims">
        <div className="wrap">
          <SecHead pill="Claims" title="Choose a claim to rerun" lead={`Four of the eleven numbers published with the ${DATASET.title} dataset. Each card is this server's rerun of it, ±${r.compare.tolerance.toFixed(2)} pp.`} />
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-draw="">
            {cards.map((c, k) => (
              <div key={c.id} className={`plan ${k === 1 ? "hot" : ""}`} data-testid={`claim-card-${c.id}`}>
                <div className="text-[13px] text-acc">
                  Claim {c.id} {k === 1 ? <span className="text-ink">(most rerun)</span> : null}
                </div>
                <div className="mt-1 text-[24px] font-semibold">
                  {c.value.toFixed(2)} <span className="text-[13px] font-normal text-muted">% published</span>
                </div>
                {[
                  ["Neighbours", `k = ${c.k}`, c.k / 11],
                  ["Rerun", `${c.rerun.toFixed(2)} %`, (c.rerun - 95) / 5],
                  ["Difference", `${c.diff >= 0 ? "+" : "−"}${Math.abs(c.diff).toFixed(3)} pp`, Math.min(1, Math.abs(c.diff) / r.compare.tolerance)],
                  ["Tolerance", `±${r.compare.tolerance.toFixed(2)} pp`, 0.5],
                  ["Training rows", r.data.train.rows.toLocaleString("en-US"), 1],
                  ["Test rows", r.data.test.rows.toLocaleString("en-US"), r.data.test.rows / r.data.train.rows],
                  ["Seed", String(r.code.seed), 0.08],
                ].map(([a, b, w]) => (
                  <div key={a as string} className="row">
                    <span className="flex items-center gap-2">
                      <CheckIcon size={12} /> {a}: <b className="num">{b}</b>
                    </span>
                    <span className="bar">
                      <i style={{ "--w": `${Math.max(6, Math.min(100, (w as number) * 100))}%` } as React.CSSProperties} />
                    </span>
                  </div>
                ))}
                <span className={`tag mt-2 w-fit ${c.within ? "ok" : "warn"}`}>{c.within ? "Within tolerance" : "Outside tolerance"}</span>
                <Link href={`/run?claim=${c.id}`} className={`btn mt-3 w-full ${k === 1 ? "btn-acc" : "btn-out"}`}>
                  Rerun {c.id}
                </Link>
              </div>
            ))}
          </div>
          <p className="mx-auto mt-6 max-w-[760px] text-center text-[12.5px] text-faint">{PROTOCOL_NOTE}</p>
        </div>
      </section>

      {/* ------------------------------------------------------------------ feature bento */}
      <section className="sec" id="features">
        <div className="wrap">
          <SecHead pill="Feature" title="The tools behind a second run" lead="A job board for bounties, a runner, a confirmation, and the rules in one contract." />
          <div className="mt-12 grid gap-4 lg:grid-cols-3">
            <div className="grid gap-4">
              <div className="card">
                <div className="rounded-lg border border-[var(--line)] p-3">
                  <div className="text-[11px] text-muted">Rerun log · {r.environment.runtime}</div>
                  <div className="logs mt-2 max-h-[120px] !p-2 !text-[10.5px]">
                    {log("data").map((l, k) => (
                      <div key={k} className={l.level}>
                        {l.msg}
                      </div>
                    ))}
                  </div>
                </div>
                <h3 className="mt-4 text-[18px]">Live job log</h3>
                <p className="mt-1 text-[13px] text-muted">Every stage writes what it checked. The log is part of the report and of its hash.</p>
              </div>
              <div className="card">
                <div className="flex items-center gap-4 rounded-lg border border-[var(--line)] p-3" data-draw="">
                  <Ring value={r.run.accuracy / 100} size={52} label={`${Math.round(r.run.accuracy)}%`} />
                  <Ring value={r.claim.value / 100} size={52} color="#f5c451" label={`${Math.round(r.claim.value)}%`} />
                  <span className="text-[12px] text-muted">rerun · claim</span>
                </div>
                <h3 className="mt-4 text-[18px]">Second run in your browser</h3>
                <p className="mt-1 text-[13px] text-muted">Run the same job on your own machine and compare the result hash with the server&apos;s.</p>
              </div>
            </div>
            <div className="grid gap-4">
              <div className="card glow">
                <span className="ic">
                  <CoinIcon size={18} />
                </span>
                <h3 className="mt-4 text-[18px]">USDG bounty escrow</h3>
                <p className="mt-1 text-[13px] text-muted">A funder escrows a bounty for one claim. It pays the same whatever the verdict, so nobody is paid to say &ldquo;reproduced&rdquo;.</p>
              </div>
              <div className="card glow">
                <span className="ic">
                  <UsersIcon size={18} />
                </span>
                <h3 className="mt-4 text-[18px]">Second-runner confirmation</h3>
                <p className="mt-1 text-[13px] text-muted">Ask for an independent rerun before payout. The confirmer earns a fixed share whatever it finds.</p>
              </div>
              <div className="card">
                <h3 className="text-[18px]">Rerun something now</h3>
                <p className="mt-1 text-[13px] text-muted">No wallet, no token, no sign-in. Takes about a second.</p>
                <Link href="/run" className="btn btn-acc mt-4 w-full">
                  Start a rerun
                </Link>
              </div>
            </div>
            <div className="grid gap-4">
              <div className="card">
                <div className="rounded-lg border border-[var(--line)] p-3">
                  <div className="tabs">
                    <span className="t on">Data</span>
                    <span className="t">Hashes</span>
                  </div>
                  <table className="tbl mt-2 text-[11px]">
                    <tbody className="num">
                      <tr>
                        <td>{r.data.train.name}</td>
                        <td>{r.data.train.sha256.slice(0, 10)}…</td>
                      </tr>
                      <tr>
                        <td>{r.data.test.name}</td>
                        <td>{r.data.test.sha256.slice(0, 10)}…</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <h3 className="mt-4 text-[18px]">Pinned code and data</h3>
                <p className="mt-1 text-[13px] text-muted">The job spec names the code version, the seed and each file&apos;s sha256 before anything runs.</p>
              </div>
              <div className="card">
                <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--line)] p-3" data-draw="">
                  <div className="min-w-0">
                    <div className="text-[11px] text-muted">Published k within ±{r.compare.tolerance.toFixed(2)}</div>
                    <div className="num text-[20px] font-semibold">
                      {claims.filter((c) => c.within).length} / {claims.length}
                    </div>
                  </div>
                  <Semi value={claims.filter((c) => c.within).length / claims.length} width={100} />
                </div>
                <h3 className="mt-4 text-[18px]">Verdict monitor</h3>
                <p className="mt-1 text-[13px] text-muted">Within, outside, or could not run — computed from numbers, never typed in by a runner.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ settlement circles */}
      <section className="sec" id="settle">
        <div className="wrap">
          <SecHead pill="Bounty process" title="How a bounty settles" />
          <div className="circles mt-12">
            {[
              { t: "Escrow", d: "The funder escrows USDG for one claim, with windows and an optional second run." },
              { t: "Rerun & submit", d: "A runner claims the job, reruns it and submits the report hash with the number." },
              { t: "Release or refund", d: "Accepted or released after review; refunded if nobody claims or the runs disagree." },
            ].map((c) => (
              <div key={c.t} className="circle">
                <div>
                  <h3 className="text-[18px]">{c.t}</h3>
                  <p className="mt-2 text-[12.5px] text-muted">{c.d}</p>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-8 text-center text-[12.5px] text-faint">
            {boardLive() ? "FroniqJobBoard is live on " + CHAIN.name + "." : "FroniqJobBoard is written and tested, not deployed yet: the board runs in practice mode with the same rules."}
          </p>
        </div>
      </section>

      {/* ------------------------------------------------------------------ why */}
      <section className="sec" id="why">
        <div className="wrap">
          <SecHead pill="Why Froniq?" title="Built for checking, not for trust" lead="We say what a rerun shows and what it does not, so a verdict can be read without guessing." />
          <div className="why mt-14">
            {[
              ["Clear claims", "One number, one table row, one source. The claim hash is fixed before a run starts."],
              ["Pinned inputs", "Code version, seed and sha256 of every file are in the job spec and in the report."],
              ["Same rule everywhere", "The verdict rule in the browser, on the server and in the contract is one line: |rerun − claim| ≤ tolerance."],
              ["Paid either way", "The bounty does not depend on the verdict. A confirmer is paid whatever it finds."],
              ["Honest limits", "A rerun is not peer review. A difference is not misconduct. Methods that differ are written down."],
              ["Open evidence", "Reports are stored by hash and anyone can recompute the result hash from the report itself."],
            ].map(([t, d], k) => (
              <div key={t} className="it" data-reveal="" style={{ "--delay": `${k * 70}ms` } as React.CSSProperties}>
                <span className="n">{String(k + 1).padStart(2, "0")}</span>
                <h3 className="mt-4 text-[18px]">{t}</h3>
                <p className="mt-1.5 text-[13px] text-muted">{d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ where the evidence lives */}
      <section className="sec" id="evidence">
        <div className="wrap">
          <SecHead pill="Evidence" title="Where the evidence lives" lead="Three places, each one you can check without us." />
          <div className="panel mt-12 grid md:grid-cols-3" data-reveal="">
            {[
              { h: <><DataIcon size={20} /> UCI archive</>, d: `${DATASET.title}, ${DATASET.authors} (${DATASET.year}), DOI ${DATASET.doi}, ${DATASET.licence}.`, href: DATASET.doiUrl },
              { h: <><span className="text-acc">◆</span> {CHAIN.name}</>, d: `Bounties, claims of jobs, report hashes and payouts on FroniqJobBoard. Bounty token USDG ${USDG.address.slice(0, 6)}…${USDG.address.slice(-4)}.`, href: CHAIN.explorer },
              { h: <><TermIcon size={20} /> Open code</>, d: "The rerun code, the contract and the tests are in this repository; the report names the code version it ran.", href: "/method#stages" },
            ].map((c, k) => (
              <a key={k} href={c.href} target={c.href.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className={`block p-7 transition-colors hover:bg-[var(--acc-soft)] ${k > 0 ? "border-t border-[var(--line)] md:border-l md:border-t-0" : ""}`}>
                <div className="flex items-center gap-2 text-[20px] font-medium">{c.h}</div>
                <p className="mt-3 text-[13px] text-muted">{c.d}</p>
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ log cards (instead of testimonials) */}
      <section className="sec" id="logs">
        <div className="wrap">
          <SecHead pill="Run log" title="What the last rerun said" lead="Not quotes from people: the log lines of the job on the dashboard above, stage by stage." />
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {r.logs.slice(0, 6).map((l, k) => (
              <div key={k} className="card">
                <div className="flex items-center gap-3 border-b border-[var(--line)] pb-3">
                  <span className="grid h-9 w-9 place-items-center rounded-lg bg-[var(--acc-soft)] text-acc">
                    <TermIcon size={16} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-medium capitalize">{l.stage === "data" ? "Data fetch" : l.stage}</div>
                    <div className="num text-[11px] text-faint">+{l.t} ms · {l.level}</div>
                  </div>
                </div>
                <p className="num mt-3 break-words text-[13px] leading-relaxed text-ink">{l.msg}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ FAQ */}
      <section className="sec" id="faq">
        <div className="wrap">
          <SecHead pill="FAQ" title="Frequently asked questions" lead="Plain answers about reruns, verdicts and bounties." />
          <div className="mt-12">
            <Faq items={FAQ} />
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ CTA band */}
      <section className="mt-28">
        <div className="band">
          <div className="wrap grid items-center gap-10 py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div data-reveal="">
              <h2 className="grad-x text-[clamp(30px,3.6vw,44px)] leading-[1.1]">Give a result its second run</h2>
              <p className="mt-4 max-w-[480px] text-[14px] text-muted">Rerun a published number in about a second, read the report, and post a bounty when a claim deserves an independent run.</p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link href="/run" className="btn btn-acc">
                  Rerun a claim <ArrowRight size={15} />
                </Link>
                <Link href="/method" className="btn btn-out">
                  Read the method
                </Link>
              </div>
            </div>
            <div className="relative hidden min-w-0 lg:block" aria-hidden="true">
              <div className="floaty pointer-events-none origin-left scale-[0.72] lg:-mr-[260px]">
                <Dashboard report={r} hash={hash} compact />
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
