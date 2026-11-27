import Link from "next/link";
import { BRAND, CHAIN, hasGithub } from "@/config/brand";
import { CaBox } from "@/components/site/CaCopy";
import { Wordmark } from "@/components/site/Mark";
import { XIcon } from "@/components/site/Icons";
import { DATASET } from "@/lib/rerun/benchmark";

/* The reference's footer: five link columns, socials in the middle of the bottom row. No phone or street address: we have none. */
export function SiteFooter() {
  const cols: { h: string; links: { href: string; label: string; ext?: boolean }[] }[] = [
    { h: "Product", links: [{ href: "/run", label: "Run a job" }, { href: "/jobs", label: "Job board" }, { href: "/report", label: "Reports" }] },
    { h: "Method", links: [{ href: "/method", label: "How it works" }, { href: "/method#limits", label: "What is not claimed" }, { href: "/method#contract", label: "Contract rules" }] },
    { h: "Evidence", links: [{ href: DATASET.doiUrl, label: "Dataset (DOI)", ext: true }, { href: CHAIN.explorer, label: "Explorer", ext: true }, { href: "/llms.txt", label: "llms.txt" }] },
    { h: "Token", links: [{ href: "/token", label: BRAND.symbol }, { href: "/token#features", label: "Token features" }] },
  ];
  return (
    <footer className="ft" data-testid="footer">
      <div className="wrap grid grid-cols-2 gap-10 md:grid-cols-[1.5fr_1fr_1fr_1fr_1fr]">
        <div className="col-span-2 min-w-0 md:col-span-1">
          <Wordmark size={19} />
          <p className="mt-4 max-w-[340px] text-[13.5px] text-muted">
            {BRAND.slogan} {BRAND.tagline}
          </p>
          <CaBox testid="footer-ca" className="mt-5 max-w-[360px]" />
        </div>
        {cols.map((c) => (
          <div key={c.h}>
            <h5>{c.h}</h5>
            <ul>
              {c.links.map((l) => (
                <li key={l.label}>
                  {l.ext ? (
                    <a href={l.href} target="_blank" rel="noreferrer">
                      {l.label}
                    </a>
                  ) : (
                    <Link href={l.href}>{l.label}</Link>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="wrap mt-12">
        <div className="flex flex-col items-start gap-4 border-t border-[var(--line)] pt-6 text-[12.5px] text-[var(--faint)] md:flex-row md:items-center md:justify-between">
          <span>
            © {new Date().getFullYear()} {BRAND.name}. Prototype on {CHAIN.name}; not affiliated with Robinhood. Not financial advice.
          </span>
          <span className="flex items-center gap-4 text-acc">
            <a href={BRAND.x} target="_blank" rel="noreferrer" aria-label={`${BRAND.name} on X`}>
              <XIcon size={15} />
            </a>
            {hasGithub ? (
              <a href={BRAND.github} target="_blank" rel="noreferrer">
                GitHub
              </a>
            ) : null}
          </span>
          <span className="mono">{BRAND.domain}</span>
        </div>
      </div>
    </footer>
  );
}
