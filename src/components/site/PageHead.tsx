/* App page header in the reference's section style: a small bordered pill, a gradient headline, a grey lead. */
export function PageHead({ kicker, title, lead, children }: { kicker: string; title: React.ReactNode; lead?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <section className="relative overflow-hidden pb-8 pt-14 sm:pt-16">
      <div className="glow-tl" aria-hidden="true" />
      <div className="wrap relative hero-in">
        <span className="pill" style={{ "--i": 0 } as React.CSSProperties}>
          {kicker}
        </span>
        <h1 className="grad mt-5 max-w-[900px] text-[clamp(32px,4.4vw,52px)] leading-[1.06]" style={{ "--i": 1 } as React.CSSProperties}>
          {title}
        </h1>
        {lead ? (
          <div className="lead max-w-[760px]" style={{ "--i": 2 } as React.CSSProperties}>
            {lead}
          </div>
        ) : null}
        {children ? <div style={{ "--i": 3 } as React.CSSProperties}>{children}</div> : null}
      </div>
    </section>
  );
}
