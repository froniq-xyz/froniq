import { Suspense } from "react";
import type { Metadata } from "next";
import { PageHead } from "@/components/site/PageHead";
import { ReportLoader } from "@/components/run/ReportLoader";
import { pageMeta } from "@/lib/seo";

export const metadata: Metadata = pageMeta({
  path: "/report",
  title: "Rerun reports | Froniq",
  description: "Open a rerun report by its hash or from a file: the claim, code and data versions, the rerun result, the difference, the tolerance, the verdict and the logs, with the hashes recomputed in your browser.",
});

export default function ReportPage() {
  return (
    <>
      <PageHead kicker="Reports" title="Every report shows its work." lead="A report is canonical JSON stored under its keccak256. Open one by hash, or check a file you were given: the result hash is recomputed here from the report's own numbers." />
      <Suspense fallback={<div className="wrap pb-20 text-muted">Loading…</div>}>
        <ReportLoader />
      </Suspense>
    </>
  );
}
