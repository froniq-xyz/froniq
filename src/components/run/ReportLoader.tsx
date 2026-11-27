"use client";

import { useSearchParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { hashText, canonical } from "@/lib/rerun/canonical";
import { reportHashOf, type Report } from "@/lib/rerun/engine";
import { ReportView } from "@/components/run/ReportView";

/*
 * Opens a report by its hash (from /api/blobs, checked: the text must hash to the address it was fetched from), or from a
 * JSON file on this computer (hashed here, nothing uploaded). Without a hash it shows the newest report of this server.
 */
export function ReportLoader() {
  const params = useSearchParams();
  const router = useRouter();
  const q = params.get("hash") ?? "";
  const [input, setInput] = useState(q);
  const [state, setState] = useState<{ report: Report; hash: string; source: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let dead = false;
    (async () => {
      setErr(null);
      setBusy(true);
      try {
        if (/^0x[0-9a-fA-F]{64}$/.test(q)) {
          const res = await fetch(`/api/blobs/${q}`);
          if (!res.ok) throw new Error(res.status === 404 ? "No report with this hash is stored here (never sent, or expired after 30 days). If you have the file, open it below." : `The store answered ${res.status}.`);
          const text = await res.text();
          if (hashText(text).toLowerCase() !== q.toLowerCase()) throw new Error("The stored text does not hash to this address. Not shown.");
          const r = JSON.parse(text) as Report;
          if (r.kind !== "report") throw new Error("This hash holds a job spec or a claim, not a report.");
          if (!dead) setState({ report: r, hash: q.toLowerCase(), source: "store" });
        } else {
          const res = await fetch("/api/rerun");
          const body = (await res.json()) as { report?: Report; hash?: string };
          if (!body.report || !body.hash) throw new Error("No report on this server yet. Run one on /run.");
          if (!dead) setState({ report: body.report, hash: body.hash, source: "newest server rerun" });
        }
      } catch (e) {
        if (!dead) {
          setState(null);
          setErr(e instanceof Error ? e.message : String(e));
        }
      } finally {
        if (!dead) setBusy(false);
      }
    })();
    return () => {
      dead = true;
    };
  }, [q]);

  async function openFile(f: File | undefined) {
    if (!f) return;
    setErr(null);
    try {
      if (f.size > 200_000) throw new Error("That file is larger than any report.");
      const text = await f.text();
      const r = JSON.parse(text) as Report;
      if (r.kind !== "report" || r.v !== 1) throw new Error("Not a Froniq report (kind must be report, v 1).");
      const hash = reportHashOf(r);
      setState({ report: r, hash, source: canonical(r) === text ? "file (canonical)" : "file (re-serialised before hashing)" });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="wrap grid gap-5 pb-10">
      <div className="panel grid gap-3 p-5 md:grid-cols-[minmax(0,1fr)_auto_auto] md:items-end">
        <label className="field">
          <span>Report hash (keccak256 of the canonical JSON, the hash a runner submits on chain)</span>
          <input className="inp num" value={input} onChange={(e) => setInput(e.target.value.trim())} placeholder="0x…" data-testid="report-hash" />
        </label>
        <button type="button" className="btn btn-acc" disabled={!/^0x[0-9a-fA-F]{64}$/.test(input)} onClick={() => router.push(`/report?hash=${input}`)}>
          Open
        </button>
        <label className="btn btn-out cursor-pointer">
          Check a file
          <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => openFile(e.target.files?.[0])} data-testid="report-file" />
        </label>
      </div>
      {busy ? <p className="text-muted">Loading…</p> : null}
      {err ? <p className="note bad">{err}</p> : null}
      {state ? (
        <>
          <p className="text-[12.5px] text-muted">
            Source: {state.source}. The hash below was recomputed in this browser.
          </p>
          <ReportView report={state.report} hash={state.hash} />
        </>
      ) : null}
    </div>
  );
}
