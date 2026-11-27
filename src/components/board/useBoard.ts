"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { USDG } from "@/config/dex";
import { boardLive } from "@/config/contracts";
import { useWallet } from "@/components/wallet/WalletProvider";
import { storageKey } from "@/config/storage";
import { CLAIMS } from "@/lib/rerun/benchmark";
import { claimHashOf } from "@/lib/rerun/engine";
import { STEP_BITS, POST_BITS, namesOf, type StatusName, type StepName } from "@/lib/board/bits";
import { checkPost, checkStep, loadBoard, newBoard, postJob, saveBoard, step as pStep, withdraw as pWithdraw, P_CONFIRMER, P_FUNDER, P_RUNNER, PracticeRefusal, type PBoard, type PInit } from "@/lib/board/practice";
import { allowanceOf, checkPostChain, checkStepChain, creditOf, encApprove, encPost, encStep, encWithdraw, usdgBalance, type JobInitArgs } from "@/lib/board/chain";
import { explain, rpcCall, simulate, waitForReceipt } from "@/lib/client";
import { CONTRACTS } from "@/config/contracts";

/*
 * One interface over two boards: the practice board (play USDG, this browser, practice clock, three practice wallets) and
 * FroniqJobBoard on Robinhood Chain (the visitor's wallet signs every step; nothing is signed for them).
 */

export type Mode = "practice" | "chain";
export type Role = "funder" | "runner" | "confirmer";

export type JobView = {
  id: number;
  claimId: string | null;
  funder: string;
  runner: string;
  confirmer: string;
  bounty: bigint;
  feeBps: number;
  confirmBps: number;
  claimValue: number;
  tolerance: number;
  agreeWithin: number;
  claimHash: string;
  specHash: string;
  status: StatusName;
  runnerVerdict: number;
  confirmVerdict: number;
  runnerValue: number;
  confirmValue: number;
  reportHash: string;
  confirmReportHash: string;
  openUntil: number;
  runBy: number;
  confirmBy: number;
  reviewBy: number;
  postedAt: number;
  closedAt: number;
  lapses: number;
  runWindow: number;
  reviewWindow: number;
  confirmWindow: number;
};

export type PostForm = { claimId: string; bounty: string; tolerance: string; openDays: number; runHours: number; reviewDays: number; confirmPct: number; confirmDays: number };

const ZERO_ADDR = "0x0000000000000000000000000000000000000000";
const isZero = (a: string) => !a || /^0x0{40}$/i.test(a);
const CLAIM_BY_HASH = new Map(CLAIMS.map((c) => [claimHashOf(c.id).toLowerCase(), c.id]));

const KEY = storageKey("practice", "board1");
const CLOCK = storageKey("practice", "clock1");

export const PRACTICE_ADDR: Record<Role, string> = { funder: P_FUNDER, runner: P_RUNNER, confirmer: P_CONFIRMER };

function practiceView(b: PBoard): JobView[] {
  return b.jobs.map((j) => ({ ...j, claimId: j.claimId, funder: j.funder, runner: j.runner, confirmer: j.confirmer })).reverse();
}

type ChainJob = Record<string, unknown> & { id: number; status: StatusName };

function chainView(j: ChainJob): JobView {
  const n = (k: string) => Number(j[k] as string | number);
  const s = (k: string) => String(j[k] ?? "");
  const claimHash = s("claimHash").toLowerCase();
  return {
    id: j.id,
    claimId: CLAIM_BY_HASH.get(claimHash) ?? null,
    funder: s("funder"),
    runner: isZero(s("runner")) ? "" : s("runner"),
    confirmer: isZero(s("confirmer")) ? "" : s("confirmer"),
    bounty: BigInt(s("bounty") || "0"),
    feeBps: n("feeBps"),
    confirmBps: n("confirmBps"),
    claimValue: n("claimValue"),
    tolerance: n("tolerance"),
    agreeWithin: n("agreeWithin"),
    claimHash,
    specHash: s("specHash"),
    status: j.status,
    runnerVerdict: n("runnerVerdict"),
    confirmVerdict: n("confirmVerdict"),
    runnerValue: n("runnerValue"),
    confirmValue: n("confirmValue"),
    reportHash: s("reportHash"),
    confirmReportHash: s("confirmReportHash"),
    openUntil: n("openUntil"),
    runBy: n("runBy"),
    confirmBy: n("confirmBy"),
    reviewBy: n("reviewBy"),
    postedAt: n("postedAt"),
    closedAt: n("closedAt"),
    lapses: n("lapses"),
    runWindow: n("runWindow"),
    reviewWindow: n("reviewWindow"),
    confirmWindow: n("confirmWindow"),
  };
}

export function useBoard(mode: Mode, role: Role) {
  const wallet = useWallet();
  const [practice, setPractice] = useState<PBoard>(() => {
    try {
      return loadBoard(localStorage.getItem(KEY)) ?? newBoard(200);
    } catch {
      return newBoard(200);
    }
  });
  const [offset, setOffset] = useState(() => {
    try {
      return Number(localStorage.getItem(CLOCK) ?? 0) || 0;
    } catch {
      return 0;
    }
  });
  const [chainJobs, setChainJobs] = useState<JobView[]>([]);
  const [chainFee, setChainFee] = useState<number | null>(null);
  const [credit, setCredit] = useState<bigint>(0n);
  const [balance, setBalance] = useState<bigint | null>(null);
  const [skew, setSkew] = useState(0);
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [wallClock, setWallClock] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    const id = setInterval(() => setWallClock(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(id);
  }, []);

  const save = useCallback((b: PBoard) => {
    const copy = loadBoard(saveBoard(b))!;
    setPractice(copy);
    try {
      localStorage.setItem(KEY, saveBoard(copy));
    } catch {
      // storage refused: the board still works for this visit
    }
  }, []);

  const now = mode === "practice" ? wallClock + offset : wallClock + skew;
  const me = mode === "practice" ? PRACTICE_ADDR[role] : wallet.address ?? "";

  // chain reads
  useEffect(() => {
    if (mode !== "chain" || !boardLive()) return;
    let dead = false;
    (async () => {
      try {
        const head = await rpcCall<{ timestamp: string } | null>("eth_getBlockByNumber", ["latest", false]).catch(() => null);
        if (!dead && head?.timestamp) setSkew(Number(BigInt(head.timestamp)) - Math.floor(Date.now() / 1000));
        const res = await fetch(`/api/jobs?n=${tick}`, { cache: "no-store" }).then((r) => r.json());
        if (dead) return;
        setChainJobs(((res?.jobs ?? []) as ChainJob[]).map(chainView));
        if (typeof res?.feeBps === "number") setChainFee(res.feeBps);
        if (wallet.address) {
          setCredit(await creditOf(wallet.address).catch(() => 0n));
          setBalance(await usdgBalance(wallet.address).catch(() => null));
        }
        setError(null);
      } catch {
        if (!dead) setError("The job board could not be read just now. Try again in a minute.");
      }
    })();
    return () => {
      dead = true;
    };
  }, [mode, wallet.address, tick]);

  // The chain board refreshes every 6 s while the tab is visible (other wallets act too).
  useEffect(() => {
    if (mode !== "chain" || !boardLive()) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") setTick((t) => t + 1);
    }, 6_000);
    return () => clearInterval(id);
  }, [mode]);

  const jobs = mode === "practice" ? practiceView(practice) : chainJobs;
  const myCredit = mode === "practice" ? practice.credit[me] ?? 0n : credit;
  const myBalance = mode === "practice" ? practice.balance[me] ?? 0n : balance;
  const feeBps = mode === "practice" ? practice.feeBps : chainFee;

  const run = useCallback(
    async (label: string, f: () => Promise<void>) => {
      setBusy(label);
      setError(null);
      setNotice(null);
      try {
        await f();
      } catch (e) {
        if (e instanceof PracticeRefusal) {
          const table = e.what === "post" ? POST_BITS : STEP_BITS;
          setError(`Refused: ${namesOf(e.bits, table).map((w) => w.label).join(", ")}.`);
        } else setError(explain(e));
      } finally {
        setBusy(null);
        setTick((t) => t + 1);
      }
    },
    [],
  );

  const sendTx = useCallback(
    async (to: string, data: string, label: string) => {
      if (!wallet.address) throw new Error("Connect a wallet first.");
      if (!wallet.onChain) throw new Error("Switch the wallet to Robinhood Chain first.");
      await simulate(wallet.address, to, data);
      const hash = await wallet.sendTransaction({ to, data });
      setNotice(`${label}: sent ${hash.slice(0, 10)}…, waiting for the receipt.`);
      const r = await waitForReceipt(hash);
      if (!r.ok) throw new Error(`${label}: the transaction reverted.`);
      setNotice(`${label}: confirmed in block ${r.blockNumber}.`);
    },
    [wallet],
  );

  const toInit = (f: PostForm, specHash: string): PInit => ({
    bounty: BigInt(Math.round(Number(f.bounty) * 1e6)),
    claimHash: claimHashOf(f.claimId),
    specHash,
    claimId: f.claimId,
    claimValue: Math.round((CLAIMS.find((c) => c.id === f.claimId)?.value ?? 0) * 1e6),
    tolerance: Math.round(Number(f.tolerance) * 1e6),
    agreeWithin: 10_000,
    openWindow: Math.round(f.openDays * 86400),
    runWindow: Math.round(f.runHours * 3600),
    confirmBps: Math.round(f.confirmPct * 100),
    confirmWindow: f.confirmPct > 0 ? Math.round(f.confirmDays * 86400) : 0,
    reviewWindow: Math.round(f.reviewDays * 86400),
  });

  const toArgs = (i: PInit): JobInitArgs => ({
    token: USDG.address as `0x${string}`,
    bounty: i.bounty,
    claimHash: i.claimHash as `0x${string}`,
    specHash: i.specHash as `0x${string}`,
    claimValue: BigInt(i.claimValue),
    tolerance: BigInt(i.tolerance),
    agreeWithin: BigInt(i.agreeWithin),
    openWindow: i.openWindow,
    runWindow: i.runWindow,
    confirmBps: i.confirmBps,
    confirmWindow: i.confirmWindow,
    reviewWindow: i.reviewWindow,
    designatedRunner: ZERO_ADDR,
  });

  /** Reason bits for posting this form now (0 = fine; allowance is ignored, the post flow approves first). */
  const checkPostNow = useCallback(
    async (f: PostForm, specHash: string): Promise<{ bits: bigint; table: typeof POST_BITS }> => {
      const init = toInit(f, specHash);
      if (mode === "practice") return { bits: checkPost(practice, init, me), table: POST_BITS };
      if (!wallet.address) return { bits: 0n, table: POST_BITS };
      const bits = await checkPostChain(toArgs(init), wallet.address);
      return { bits: bits & ~(1n << 11n), table: POST_BITS };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, practice, me, wallet.address],
  );

  const post = (f: PostForm, specHash: string) =>
    run("post", async () => {
      const init = toInit(f, specHash);
      if (mode === "practice") {
        const b = loadBoard(saveBoard(practice))!;
        const id = postJob(b, me, init, now);
        save(b);
        setNotice(`Job #${id} posted on the practice board.`);
        return;
      }
      const args = toArgs(init);
      const allowance = await allowanceOf(wallet.address ?? "").catch(() => 0n);
      if (allowance < args.bounty) await sendTx(USDG.address, encApprove(args.bounty), "Approve USDG");
      const bits = await checkPostChain(args, wallet.address ?? "");
      if (bits !== 0n) throw new Error(`Refused before signing: ${namesOf(bits, POST_BITS).map((w) => w.label).join(", ")}.`);
      await sendTx(CONTRACTS.board, encPost(args), "Post bounty");
    });

  const stepBits = useCallback(
    async (job: JobView, s: StepName): Promise<bigint> => {
      if (mode === "practice") return checkStep(practice, job.id, me, s, now, job.claimValue, "0x1");
      if (!wallet.address) return -1n;
      return checkStepChain(job.id, wallet.address, s, BigInt(job.claimValue)).catch(() => -1n);
    },
    [mode, practice, me, now, wallet.address],
  );

  const act = (job: JobView, s: StepName, arg: { reportHash?: string; value?: number; ran?: boolean } = {}) =>
    run(s, async () => {
      if (mode === "practice") {
        const b = loadBoard(saveBoard(practice))!;
        pStep(b, job.id, me, s, now, arg);
        save(b);
        setNotice(`Job #${job.id}: ${s} done on the practice board.`);
        return;
      }
      const bits = await checkStepChain(job.id, wallet.address ?? "", s, BigInt(arg.value ?? 0), arg.reportHash ?? `0x${"11".repeat(32)}`);
      if (bits !== 0n) throw new Error(`Refused before signing: ${namesOf(bits, STEP_BITS).map((w) => w.label).join(", ")}.`);
      await sendTx(CONTRACTS.board, encStep(s, job.id, { reportHash: arg.reportHash, value: BigInt(arg.value ?? 0), ran: arg.ran }), `Job #${job.id} ${s}`);
    });

  const withdraw = () =>
    run("withdraw", async () => {
      if (mode === "practice") {
        const b = loadBoard(saveBoard(practice))!;
        const v = pWithdraw(b, me);
        save(b);
        setNotice(`Withdrew ${Number(v) / 1e6} play USDG to the practice wallet.`);
        return;
      }
      await sendTx(CONTRACTS.board, encWithdraw(wallet.address ?? ""), "Withdraw");
    });

  const advance = (seconds: number) => {
    const next = offset + seconds;
    setOffset(next);
    try {
      localStorage.setItem(CLOCK, String(next));
    } catch {
      // ignore
    }
  };

  const reset = () => {
    save(newBoard(200));
    setOffset(0);
    try {
      localStorage.setItem(CLOCK, "0");
    } catch {
      // ignore
    }
  };

  const stats = useMemo(() => {
    const open = jobs.filter((j) => ["Open", "Claimed", "Submitted", "Confirmed", "Contested"].includes(j.status));
    const escrow = open.reduce((a, j) => a + j.bounty, 0n);
    const paid = jobs.filter((j) => j.status === "Paid").length;
    const within = jobs.filter((j) => j.runnerVerdict === 1).length;
    const reported = jobs.filter((j) => j.runnerVerdict > 0).length;
    return { open: open.length, escrow, paid, within, reported, total: jobs.length };
  }, [jobs]);

  return { jobs, me, now, offset, feeBps, credit: myCredit, balance: myBalance, busy, error, notice, stats, post, act, withdraw, advance, reset, stepBits, checkPostNow, refresh: () => setTick((t) => t + 1), log: mode === "practice" ? practice.log : [] };
}
