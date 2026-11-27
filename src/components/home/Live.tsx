"use client";

import { useEffect, useRef, useState } from "react";
import { CHAIN } from "@/config/brand";
import { gwei, useChain } from "@/components/site/useChain";
import { STAGES } from "@/lib/rerun/engine";
import { CheckIcon, PlusIcon } from "@/components/site/Icons";

/** Robinhood Chain head block and gas, refreshed from /api/chain; the number flashes green when it changes. */
export function LiveBlock() {
  const { data } = useChain();
  const [flash, setFlash] = useState(0);
  const last = useRef<number | null>(null);
  useEffect(() => {
    const b = data?.block ?? null;
    if (b !== null && last.current !== null && b !== last.current) setFlash((n) => n + 1);
    last.current = b;
  }, [data?.block]);
  return (
    <span className="inline-flex items-center gap-2 rounded-lg border border-[var(--acc-line)] bg-[var(--acc-soft)] px-3 py-1.5 text-[11.5px]" title={`${CHAIN.name}, read through the site relay`} data-testid="live-block">
      <span className="live-dot" aria-hidden="true" />
      <span className="text-muted">{CHAIN.name}</span>
      <span key={flash} className={`num ${flash ? "flash" : ""}`}>
        #{data?.block ? data.block.toLocaleString("en-US") : "…"}
      </span>
      <span className="num hidden text-faint sm:inline">{gwei(data?.gasPriceWei)} gwei</span>
    </span>
  );
}

/** The hero's job-in-progress loop: five stage dots light in turn, then the verdict of the real report shows. */
export function StageLoop({ verdict }: { verdict: string }) {
  const [i, setI] = useState<number>(STAGES.length);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => setI((n) => (n >= STAGES.length + 2 ? 0 : n + 1)), 850);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="box">
      <div className="flex items-center justify-between">
        <h4>Job stages</h4>
        <span className={`tag ${i >= STAGES.length ? (verdict === "within" ? "ok" : "warn") : ""}`}>{i >= STAGES.length ? (verdict === "within" ? "Within tolerance" : "Outside tolerance") : "Running"}</span>
      </div>
      <ol className="mt-3 grid grid-cols-5 gap-2">
        {STAGES.map((s, k) => (
          <li key={s} className="grid justify-items-center gap-1.5 text-center">
            <span className={`grid h-7 w-7 place-items-center rounded-full border text-[10px] transition-all duration-300 ${k < i ? "border-transparent bg-[var(--acc-2)] text-white" : k === i ? "border-[var(--acc)] text-acc shadow-[0_0_0_4px_rgba(31,184,98,0.15)]" : "border-[var(--line-2)] text-faint"}`}>
              {k < i ? <CheckIcon size={12} /> : k + 1}
            </span>
            <span className="text-[10px] capitalize text-muted">{s === "data" ? "data" : s.slice(0, 7)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** FAQ accordion in the reference's style (green +, the open item tinted). */
export function Faq({ items }: { items: { q: string; a: string }[] }) {
  const [open, setOpen] = useState(0);
  return (
    <div className="mx-auto grid max-w-[760px] gap-3">
      {items.map((it, k) => (
        <div key={it.q} className="faq" data-open={open === k} data-reveal="" style={{ "--delay": `${k * 60}ms` } as React.CSSProperties}>
          <button type="button" className="q" aria-expanded={open === k} onClick={() => setOpen(open === k ? -1 : k)}>
            {it.q}
            <span className="pm" aria-hidden="true">
              <PlusIcon size={13} />
            </span>
          </button>
          <div className="a">
            <div>
              <p>{it.a}</p>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
