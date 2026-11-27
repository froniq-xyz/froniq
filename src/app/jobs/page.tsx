import type { Metadata } from "next";
import { PageHead } from "@/components/site/PageHead";
import { ClientOnly } from "@/components/board/ClientOnly";
import { BoardApp } from "@/components/board/BoardApp";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  path: "/jobs",
  title: "Job board: bounties for reruns | Froniq",
  description: "Post a USDG bounty for a rerun of one research claim, claim a job, submit the report hash, confirm with a second run, then accept, release or refund under the rules of FroniqJobBoard on Robinhood Chain. Practice mode needs no wallet.",
});

export default function JobsPage() {
  return (
    <>
      <PageHead kicker="Job board · Prototype" title="Bounties for a second run." lead="A funder escrows USDG for one claim. A runner claims the job, reruns it and submits the report hash; the contract computes the verdict. With a second run asked, another runner confirms before anything is paid. Try the whole flow on the practice board first: three practice wallets, play USDG, a clock you can move." />
      <ClientOnly fallback={<div className="wrap pb-20 text-muted">Loading the board…</div>}>
        <BoardApp />
      </ClientOnly>
    </>
  );
}
