import { Suspense } from "react";
import type { Metadata } from "next";
import { PageHead } from "@/components/site/PageHead";
import { RunConsole } from "@/components/run/RunConsole";
import { DATASET } from "@/lib/rerun/benchmark";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  path: "/run",
  title: "Run a rerun job | Froniq",
  description: "Rerun one published k-NN accuracy from the optdigits dataset with pinned code and data: five stages, logs, a verdict against your tolerance, and a second run in your own browser.",
});

export default function RunPage() {
  return (
    <>
      <PageHead
        kicker="Rerun job · Prototype"
        title="Run the job. Then run it again."
        lead={
          <>
            Benchmark #1 reruns the k-nearest-neighbour test accuracies published with the {DATASET.title} dataset ({DATASET.authors}, {DATASET.year}). Pick a claim and a tolerance; the server runs all five stages, and your browser can run the same code as the second run.
          </>
        }
      />
      <Suspense fallback={<div className="wrap pb-20 text-muted">Loading the console…</div>}>
        <RunConsole />
      </Suspense>
    </>
  );
}
