import { BRAND, CHAIN, TOKEN, buyUrl, chartUrl } from "@/config/brand";
import { CaBox } from "@/components/site/CaCopy";
import { PageHead } from "@/components/site/PageHead";
import { JsonLd } from "@/components/JsonLd";
import { breadcrumbLd, pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  path: "/token",
  title: `${BRAND.symbol}: the community token of Froniq`,
  description: `${BRAND.symbol} on ${BRAND.chainName}: contract address, launch status and token features (Concept). Reruns, reports and USDG bounties on Froniq work without the token.`,
});

const FEATURES = [
  ["Extra analysis quota (more reruns per day per network)", "Concept"],
  ["Lower fee on compute jobs for holders", "Concept"],
  ["Rerun jobs, reports, second run in the browser", "Works without the token"],
  ["USDG bounties on FroniqJobBoard", "Works without the token"],
];

export default function TokenPage() {
  const live = TOKEN.isLive;
  const chart = chartUrl(BRAND.ca);
  return (
    <>
      <JsonLd data={breadcrumbLd([{ name: BRAND.symbol, path: "/token" }])} />
      <PageHead kicker={`${BRAND.tokenName} · ${CHAIN.name}`} title={<>{BRAND.symbol}, the community token.</>} lead={`The community token of ${BRAND.name}. Bounties are paid in USDG and every feature on this site works without ${BRAND.symbol}.`} />
      <div className="wrap grid gap-6 pb-10 lg:grid-cols-2">
        <section className="panel grid content-start gap-5 p-6" data-testid="token-panel">
          <div className="flex items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/mark-tile.webp?v=c47be542" alt={`${BRAND.symbol} token logo`} width={56} height={56} className="rounded-[12px]" data-testid="token-logo" />
            <div>
              <p className="text-[22px] font-semibold">{BRAND.tokenName}</p>
              <p className="mono text-[13px] text-muted">
                {BRAND.symbol} · {CHAIN.name} · gas ETH
              </p>
            </div>
          </div>
          <CaBox testid="token-ca" />
          <p className="text-[14px] text-muted">
            {live
              ? "This is the only contract of the token. Anything trading under the name at another address is not this project. We never send direct messages first."
              : "Not launched yet. The address is published here and on X at launch; anything earlier is not this project. Launchpad: TBA."}
          </p>
          <div className="flex flex-wrap gap-3">
            <a className="btn btn-acc btn-sm" href={buyUrl()} target="_blank" rel="noreferrer">
              {live ? "Open on the launchpad" : "At launch"}
            </a>
            {chart ? (
              <a className="btn btn-out btn-sm" href={chart} target="_blank" rel="noreferrer">
                Chart
              </a>
            ) : null}
            <a className="btn btn-out btn-sm" href={BRAND.x} target="_blank" rel="noreferrer">
              {BRAND.xHandle}
            </a>
          </div>
        </section>
        <section className="panel p-6" id="features">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[22px]">Token features</h2>
            <span className="tag warn">Concept</span>
          </div>
          <table className="tbl mt-4">
            <tbody>
              {FEATURES.map(([f, s]) => (
                <tr key={f}>
                  <td>{f}</td>
                  <td className="text-right">
                    <span className={`tag ${s === "Concept" ? "warn" : "ok"}`}>{s}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-5 text-[13.5px] text-muted">
            Token features are Concept until they are built and listed here as working. The product has to prove itself through the quality of its reruns and reports first. Holding the token gives no share of fees or bounties, and nothing here is a promise of value.
          </p>
        </section>
      </div>
    </>
  );
}
