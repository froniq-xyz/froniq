"use client";

import { useState } from "react";
import { encodeAbiParameters } from "viem";
import artifacts from "@/lib/contracts/artifacts.json";
import { CHAIN, isAddress } from "@/config/brand";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { explain, waitForReceipt } from "@/lib/client";

/* Deploys FroniqJobBoard(feeRecipient, feeBps) from the owner's wallet and prints what to paste into src/config/contracts.ts. */
export function DeployPanel() {
  const wallet = useWallet();
  const { open } = useWalletModal();
  const [recipient, setRecipient] = useState("");
  const [bps, setBps] = useState(100);
  const [out, setOut] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const a = artifacts.contracts.FroniqJobBoard;
  const to = recipient || wallet.address || "";
  const ok = Number.isInteger(bps) && bps >= 0 && bps <= 300 && (bps === 0 || isAddress(to));

  async function deploy() {
    setErr(null);
    setOut(null);
    setBusy(true);
    try {
      const args = encodeAbiParameters([{ type: "address" }, { type: "uint16" }], [(isAddress(to) ? to : "0x0000000000000000000000000000000000000000") as `0x${string}`, bps]);
      const hash = await wallet.sendTransaction({ data: a.creation + args.slice(2) });
      const r = await waitForReceipt(hash, 300_000);
      if (!r.ok || !r.contractAddress) throw new Error("The deployment reverted.");
      setOut(`board: "${r.contractAddress}",\nblock: ${r.blockNumber},\ntx: "${hash}",`);
    } catch (e) {
      setErr(explain(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="wrap pb-28">
      <section className="panel grid max-w-[720px] gap-4">
        <p className="text-[14px] text-muted">
          Creation code {(a.creation.length - 2) / 2} bytes, sha256 {a.sha256.slice(0, 16)}…. Network: {CHAIN.name} ({CHAIN.id}).
        </p>
        <label className="field">
          <span>Fee recipient (empty = the connected wallet)</span>
          <input className="inp mono" value={recipient} onChange={(e) => setRecipient(e.target.value.trim())} placeholder={wallet.address ?? "0x…"} />
        </label>
        <label className="field max-w-[240px]">
          <span>Fee in basis points (0–300)</span>
          <input className="inp" type="number" min={0} max={300} value={bps} onChange={(e) => setBps(Number(e.target.value))} />
        </label>
        {!wallet.address ? (
          <button type="button" className="btn btn-acc" onClick={open}>
            Connect the owner wallet
          </button>
        ) : !wallet.onChain ? (
          <button type="button" className="btn btn-out" onClick={wallet.switchNetwork}>
            Switch to {CHAIN.name}
          </button>
        ) : (
          <button type="button" className="btn btn-acc" disabled={!ok || busy} onClick={deploy} data-testid="deploy-go">
            {busy ? "Waiting for the receipt…" : `Deploy with fee ${(bps / 100).toFixed(2)} %`}
          </button>
        )}
        {err ? <p className="note bad">{err}</p> : null}
        {out ? (
          <pre className="overflow-x-auto rounded-2xl border border-[var(--line-2)] bg-black/40 p-4 text-[12.5px]" data-testid="deploy-out">
            {out}
          </pre>
        ) : null}
        <p className="text-[13px] text-[var(--faint)]">
          Then: paste the three lines into DEPLOYED in src/config/contracts.ts, run npm run verify-deployment, and verify the source with the kit in referensi/explorer.
        </p>
      </section>
    </div>
  );
}
