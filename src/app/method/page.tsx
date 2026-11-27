import type { Metadata } from "next";
import Link from "next/link";
import { CHAIN, explorerAddress, explorerToken } from "@/config/brand";
import { CONTRACTS, boardLive } from "@/config/contracts";
import { USDG } from "@/config/dex";
import { PageHead } from "@/components/site/PageHead";
import { Faq } from "@/components/home/Live";
import { JsonLd } from "@/components/JsonLd";
import { FAQ } from "@/lib/faq";
import { faqLd, pageMeta } from "@/lib/seo";
import { CLAIMS, CODE, DATASET, PROTOCOL_NOTE } from "@/lib/rerun/benchmark";

export const metadata: Metadata = pageMeta({
  path: "/method",
  title: "How it works | Froniq",
  description: "How a Froniq rerun job works: the five stages, the pinned dataset and code, the verdict rule, what a report contains, what is not claimed, and the rules of the FroniqJobBoard bounty contract.",
});

const STAGES: [string, string][] = [
  ["Environment", "Records the runtime, platform and core count, the code name and version (froniq-knn 1.0.0), the seed, and the hash of the job spec (claim, tolerance, code version, data hashes)."],
  ["Data fetch", "Downloads the training and test files from the UCI archive (server) or the site's mirror (browser, or when the archive does not answer) and stops unless each one hashes to the sha256 pinned in the job spec. Then it checks the row count and the class counts against the dataset's own documentation."],
  ["Run", "Classifies all 1,797 test digits with k-nearest neighbours (squared Euclidean distance on the 64 counts, all 3,823 training rows) for k = 1 to 11 in one pass. Ties are broken by fixed rules, so the result is deterministic."],
  ["Compare", "Puts the rerun accuracy next to the published number. Verdict: within tolerance when |rerun − claim| ≤ tolerance, otherwise outside. Values are integers scaled by 10⁶, exactly as the contract stores them."],
  ["Report", "Writes the claim, versions and hashes, environment, the full confusion matrix, the comparison, notes and every log line as canonical JSON. resultHash covers what any honest rerun must reproduce; the report hash covers everything."],
];

const RULES: [string, string][] = [
  ["Post", "A funder escrows a USDG bounty for one claim: claim hash, spec hash, claimed value, tolerance, agreement margin, open window (1 h to 90 d), run window (10 min to 30 d), optional second-run share (up to 30 %) with its window, review window (1 h to 14 d), optional named runner. The amount is measured on arrival; fee-on-transfer tokens are refused."],
  ["Claim", "Any address except the funder (or only the named runner) takes the job. The run deadline starts. The runner may give the job back; after the deadline anyone may lapse the claim and the job reopens, or is refunded if its open window has passed."],
  ["Submit", "The runner submits the report hash, the number it got and whether it ran. The contract computes the verdict; the runner cannot type one."],
  ["Second run", "If asked, a third address (not funder, not runner) confirms with its own report before the confirm deadline. It earns the share whatever it finds. Same verdict and values within the margin: Confirmed. Otherwise: Contested."],
  ["Payout", "The funder may accept at any time (Submitted, Confirmed, Contested within its review window). After the review window anyone may release a Submitted or Confirmed job. No confirmation before its deadline: anyone may release without the share, which returns to the funder. The bounty pays the same whatever the verdict."],
  ["Refunds", "Cancel (funder, before anyone claims), expire (anyone, after the open window), lapse past the open window, and settle (anyone, a Contested job after its review window: the confirmer is paid its share, the rest returns to the funder, the runner gets nothing)."],
  ["Credits", "Every outcome becomes credits that their owner withdraws to any address (pull payments): a token that blocks one address cannot freeze anyone else's money."],
  ["Fee and admin", "A platform fee fixed at deployment, at most 3 %, taken only when a runner is paid, never from refunds. No admin, no pause over other people's jobs, no upgrade, not payable; native ETH is not supported."],
];

export default function MethodPage() {
  return (
    <>
      <JsonLd data={faqLd(FAQ)} />
      <PageHead kicker="How it works" title="A rerun job, stage by stage." lead="Everything below runs as open code on this site or is enforced by the contract. Where something is a limit, it says so." />
      <div className="wrap grid gap-16 pb-10">
        <section id="stages">
          <h2 className="grad text-[30px]">The five stages</h2>
          <div className="panel mt-5">
            {STAGES.map(([k, v], i) => (
              <div key={k} className="grid grid-cols-1 gap-2 border-t border-[var(--line)] p-5 first:border-t-0 md:grid-cols-[200px_minmax(0,1fr)]" data-reveal="">
                <p className="flex items-center gap-3 text-[15px]">
                  <span className="inline-grid h-7 w-8 place-items-center rounded-md bg-[var(--acc-2)] text-[13px] font-semibold text-white">{String(i + 1).padStart(2, "0")}</span>
                  {k}
                </p>
                <p className="text-[14px] text-muted">{v}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="data" className="grid gap-5 lg:grid-cols-2">
          <div className="panel p-6">
            <h2 className="text-[22px]">Benchmark #1: data and claims</h2>
            <p className="mt-3 text-[14px] text-muted">
              {DATASET.title}, {DATASET.authors}, {DATASET.year}. {DATASET.publisher},{" "}
              <a className="text-acc" href={DATASET.doiUrl} target="_blank" rel="noreferrer">
                doi.org/{DATASET.doi}
              </a>{" "}
              ({DATASET.licence}). The eleven claims are the k-NN test accuracies printed in the dataset&apos;s description file (optdigits.names).
            </p>
            <table className="tbl mt-4 text-[12px]">
              <tbody className="num">
                {(["train", "test", "names"] as const).map((k) => (
                  <tr key={k}>
                    <td>{DATASET.files[k].name}</td>
                    <td className="break-all text-muted">sha256 {DATASET.files[k].sha256}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-4 text-[12.5px] text-faint">{PROTOCOL_NOTE}</p>
          </div>
          <div className="panel p-6">
            <h2 className="text-[22px]">Code and claims</h2>
            <p className="mt-3 text-[14px] text-muted">
              {CODE.name} {CODE.version} ({CODE.path}): {CODE.method}. Ties: {CODE.tieRule}. Seed {CODE.seed}: {CODE.seedNote}.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {CLAIMS.map((c) => (
                <Link key={c.id} href={`/run?claim=${c.id}`} className="tag hover:border-[var(--acc)]">
                  {c.id} · {c.value.toFixed(2)} %
                </Link>
              ))}
            </div>
          </div>
        </section>

        <section id="limits" className="panel p-6">
          <h2 className="text-[22px]">What Froniq does not claim</h2>
          <ul className="mt-4 grid gap-2 text-[14px] text-muted md:grid-cols-2">
            <li>· A rerun is not peer review, and outside tolerance is not a finding of misconduct.</li>
            <li>· Only benchmark #1 runs today. Intake of other papers, code and datasets is Concept.</li>
            <li>· No attested hardware: the server and your browser run ordinary code. The second run in your browser is independent of our server, not of our code.</li>
            <li>· No language model is used anywhere in a rerun or a report.</li>
            <li>· Reports are stored for 30 days by hash (kv store when configured, else one server&apos;s memory). Keep the JSON you care about.</li>
            <li>· The job board contract is written and tested; it is {boardLive() ? "live" : "not deployed yet"}. {boardLive() ? "Bounties move real USDG" : "Bounties move real USDG once it is"}: read the rules below first.</li>
          </ul>
        </section>

        <section id="contract">
          <h2 className="grad text-[30px]">The bounty rules (FroniqJobBoard)</h2>
          <div className="panel mt-5">
            {RULES.map(([k, v], i) => (
              <div key={k} className="grid grid-cols-1 gap-2 border-t border-[var(--line)] p-5 first:border-t-0 md:grid-cols-[200px_minmax(0,1fr)]" data-reveal="">
                <p className="text-[15px]">
                  <span className="num mr-2 text-acc">{String(i + 1).padStart(2, "0")}</span>
                  {k}
                </p>
                <p className="text-[14px] text-muted">{v}</p>
              </div>
            ))}
          </div>
          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <div className="panel p-6">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[20px]">The contract</h3>
                <span className={`tag ${boardLive() ? "ok" : "warn"}`}>{boardLive() ? "Live" : "Not deployed"}</span>
              </div>
              <p className="mt-3 text-[14px] text-muted">
                FroniqJobBoard with the internal library FroniqBountyMath, Solidity 0.8.28. Every refusal has a view that returns reason bits before anyone signs: checkPost and checkStep. Tests: unit, hostile tokens (fee-on-transfer, false-returning, no-return, blocklist, re-entrant), fuzz, invariants, and a fork of {CHAIN.name} with the real USDG.
              </p>
              <p className="mt-3 text-[13px]">
                {boardLive() ? (
                  <a className="text-acc" href={explorerAddress(CONTRACTS.board)} target="_blank" rel="noreferrer">
                    {CONTRACTS.board}
                  </a>
                ) : (
                  <span className="text-faint">Address published here after the owner deploys it.</span>
                )}
              </p>
            </div>
            <div className="panel p-6">
              <h3 className="text-[20px]">Bounty token</h3>
              <p className="mt-3 text-[14px] text-muted">
                USDG on {CHAIN.name}, read on chain: name &ldquo;Global Dollar&rdquo;, symbol USDG, 6 decimals.{" "}
                <a className="text-acc break-all" href={explorerToken(USDG.address)} target="_blank" rel="noreferrer">
                  {USDG.address}
                </a>
                . Many tokens use the same symbol; the site offers only this address.
              </p>
            </div>
          </div>
        </section>

        <section id="faq">
          <h2 className="grad mb-6 text-center text-[30px]">Questions</h2>
          <Faq items={FAQ} />
        </section>
      </div>
    </>
  );
}
