"use client";

import { checkReport, type Report } from "@/lib/rerun/engine";
import { DATASET } from "@/lib/rerun/benchmark";
import { canonical } from "@/lib/rerun/canonical";
import { CopyChip } from "@/components/site/CaCopy";
import { Ring, Semi } from "@/components/viz/Viz";

/* One rerun report, the core deliverable: claim, code + data versions, environment, result, difference, verdict, logs, hashes. */
export function ReportView({ report: r, hash }: { report: Report; hash: string }) {
  const c = checkReport(r);
  const used = r.compare.tolerance > 0 ? Math.abs(r.compare.difference) / r.compare.tolerance : 0;
  const max = Math.max(...r.run.confusion.map((v, i) => (i % 11 === 0 ? 0 : v)), 1);
  const download = () => {
    const blob = new Blob([canonical(r)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `froniq-report-${r.claim.id}-${hash.slice(2, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  return (
    <div className="grid gap-4" data-testid="report" data-draw="">
      <div className="panel grid gap-5 p-5 lg:grid-cols-[1.2fr_1fr]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="pill">Report</span>
            <span className={`tag ${r.compare.verdict === "within" ? "ok" : "warn"}`} data-testid="verdict">
              {r.compare.verdict === "within" ? "Within tolerance" : r.compare.verdict === "outside" ? "Outside tolerance" : "Could not run"}
            </span>
            <span className={`tag ${c.resultOk && c.verdictOk ? "ok" : "bad"}`}>{c.resultOk && c.verdictOk ? "Self-check passed" : "Self-check FAILED"}</span>
          </div>
          <h2 className="mt-4 text-[22px] leading-tight">
            Claim {r.claim.id}: {r.claim.value.toFixed(2)} % test accuracy with k = {r.claim.k}
          </h2>
          <p className="mt-1 text-[13px] text-muted">
            {r.claim.dataset}, DOI{" "}
            <a className="text-acc" href={DATASET.doiUrl} target="_blank" rel="noreferrer">
              {r.claim.doi}
            </a>{" "}
            · {r.claim.where}
          </p>
          <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Published", `${r.compare.claimed.toFixed(2)} %`],
              ["Rerun", `${r.compare.rerun.toFixed(4)} %`],
              ["Difference", `${r.compare.difference >= 0 ? "+" : "−"}${Math.abs(r.compare.difference).toFixed(4)} pp`],
              ["Tolerance", `±${r.compare.tolerance.toFixed(2)} pp`],
            ].map(([k, v]) => (
              <div key={k} className="stat !block">
                <dt className="lbl">{k}</dt>
                <dd className="val num !text-[17px]">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="flex flex-wrap items-center justify-around gap-4">
          <div className="grid justify-items-center gap-1">
            <Ring value={r.run.accuracy / 100} size={92} stroke={8} label={`${r.run.accuracy.toFixed(1)}%`} />
            <span className="text-[11.5px] text-muted">{r.run.correct} of {r.run.total} correct</span>
          </div>
          <div className="grid justify-items-center gap-1">
            <Semi value={Math.max(0, 1 - Math.min(1, used))} width={140} label={`${(used * 100).toFixed(0)}% used`} />
            <span className="text-[11.5px] text-muted">tolerance used</span>
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="box">
          <h4>Versions and hashes</h4>
          <table className="tbl mt-2 text-[12px]">
            <tbody>
              <tr>
                <td className="text-muted">Report hash</td>
                <td>
                  <CopyChip value={hash} head={10} tail={6} />
                </td>
              </tr>
              <tr>
                <td className="text-muted">Result hash</td>
                <td>
                  <CopyChip value={r.resultHash} head={10} tail={6} />
                </td>
              </tr>
              <tr>
                <td className="text-muted">Job spec</td>
                <td>
                  <CopyChip value={r.specHash} head={10} tail={6} />
                </td>
              </tr>
              <tr>
                <td className="text-muted">Code</td>
                <td className="num">
                  {r.code.name} {r.code.version} · {r.code.path} · seed {r.code.seed}
                </td>
              </tr>
              {(["train", "test"] as const).map((k) => (
                <tr key={k}>
                  <td className="text-muted">{r.data[k].name}</td>
                  <td className="num break-all">
                    sha256 {r.data[k].sha256.slice(0, 16)}… · {r.data[k].rows} rows · {r.data[k].source}
                  </td>
                </tr>
              ))}
              <tr>
                <td className="text-muted">Environment</td>
                <td className="num">
                  {r.environment.runtime} · {r.environment.platform} · {r.environment.where}
                </td>
              </tr>
              <tr>
                <td className="text-muted">Method</td>
                <td>{r.code.method}</td>
              </tr>
              <tr>
                <td className="text-muted">Ties</td>
                <td>{r.code.tieRule}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="box">
          <h4>Confusion matrix (k = {r.run.k})</h4>
          <p className="text-[11.5px] text-faint">Rows: true digit. Columns: predicted. Diagonal = correct.</p>
          <div className="matrix mt-3" role="table" aria-label="Confusion matrix">
            <span />
            {Array.from({ length: 10 }, (_, i) => (
              <span key={`h${i}`} className="text-faint">
                {i}
              </span>
            ))}
            {Array.from({ length: 10 }, (_, t) => [
              <span key={`r${t}`} className="text-faint">
                {t}
              </span>,
              ...Array.from({ length: 10 }, (_, p) => {
                const v = r.run.confusion[t * 10 + p];
                const diag = t === p;
                return (
                  <span key={`${t}-${p}`} style={{ background: diag ? "rgba(31,184,98,0.28)" : v ? `rgba(245,196,81,${0.12 + (0.6 * v) / max})` : "rgba(255,255,255,0.02)", color: diag ? "#fff" : v ? "#111" : undefined }}>
                    {v || ""}
                  </span>
                );
              }),
            ])}
          </div>
        </div>
      </div>

      <div className="box">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4>Logs</h4>
          <button type="button" className="btn btn-out btn-sm" onClick={download} data-testid="download-report">
            Download report JSON
          </button>
        </div>
        <div className="logs mt-2">
          {r.logs.map((l, k) => (
            <div key={k}>
              <span className="t">+{String(l.t).padStart(4, " ")} ms</span> <span className="t">[{l.stage}]</span> <span className={l.level}>{l.msg}</span>
            </div>
          ))}
        </div>
        <ul className="mt-3 grid gap-1 text-[12.5px] text-muted">
          {r.notes.map((n) => (
            <li key={n}>· {n}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
