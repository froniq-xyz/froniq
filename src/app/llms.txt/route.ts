import { BRAND, CHAIN } from "@/config/brand";
import { CONTRACTS, boardLive } from "@/config/contracts";
import { USDG } from "@/config/dex";
import { DATASET } from "@/lib/rerun/benchmark";

export const dynamic = "force-static";

export function GET() {
  const lines = [
    `# ${BRAND.name}`,
    "",
    `> ${BRAND.slogan} ${BRAND.tagline} A rerun job takes one published number (today: the k-NN test accuracies printed with the "${DATASET.title}" dataset, ${DATASET.authors}, ${DATASET.year}, DOI ${DATASET.doi}), pins the code version and the data sha256, reruns it in five stages (environment, data fetch, run, compare, report) and writes a report with the claim, the rerun number, the difference, the tolerance, the verdict and the logs. Funders can escrow a USDG bounty for a rerun on FroniqJobBoard; a runner submits the report hash; a second runner can confirm before payout. Prototype; no token needed. Not affiliated with Robinhood.`,
    "",
    `Network: ${CHAIN.name} (chain ${CHAIN.id}), bounty token USDG ${USDG.address}`,
    `Run a job: ${BRAND.url}/run`,
    `Job board: ${BRAND.url}/jobs`,
    `Reports: ${BRAND.url}/report`,
    `How it works: ${BRAND.url}/method`,
    `Rerun API: POST ${BRAND.url}/api/rerun {"claimId":"k1","tolerance":0.5}`,
    `Newest default report: GET ${BRAND.url}/api/rerun`,
    `Stored reports: GET ${BRAND.url}/api/blobs/<keccak256 of canonical JSON>`,
    `Jobs (JSON): ${BRAND.url}/api/jobs`,
    `FroniqJobBoard: ${boardLive() ? CONTRACTS.board : "not deployed yet"}`,
  ];
  return new Response(lines.join("\n") + "\n", { headers: { "content-type": "text/plain; charset=utf-8" } });
}
