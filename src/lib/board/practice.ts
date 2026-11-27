import { STEP, STEP_BITS, POST_BITS, type StatusName, type StepName } from "./bits";

/*
 * Practice board: the same state machine as FroniqJobBoard, run in the browser on play USDG (no wallet, no chain), so the
 * whole flow — post, claim, rerun, submit, confirm, accept or release — can be tried before anyone escrows real money. Same
 * reason bits, windows, verdict rule and payout split. A practice clock (now + offset) lets a visitor jump past a deadline.
 * practice.test.ts replays the contract's own test cases against it.
 */

export const P_FUNDER = "0x000000000000000000000000000000000000f00d";
export const P_RUNNER = "0x0000000000000000000000000000000000000b0b";
export const P_CONFIRMER = "0x0000000000000000000000000000000000000c0c";
export const P_TREASURY = "0x0000000000000000000000000000000000007ea5";

export const MAX_FEE_BPS = 300;
export const MAX_CONFIRM_BPS = 3_000;
const MAX_BOUNTY = 10n ** 30n;
const MAX_ABS = 10n ** 15n;
const ZERO = `0x${"0".repeat(64)}`;

export type PInit = {
  bounty: bigint;
  claimHash: string;
  specHash: string;
  claimId: string;
  claimValue: number;
  tolerance: number;
  agreeWithin: number;
  openWindow: number;
  runWindow: number;
  confirmBps: number;
  confirmWindow: number;
  reviewWindow: number;
};

export type PJob = PInit & {
  id: number;
  funder: string;
  feeBps: number;
  openUntil: number;
  postedAt: number;
  status: StatusName;
  runner: string;
  runBy: number;
  confirmer: string;
  confirmBy: number;
  reviewBy: number;
  closedAt: number;
  lapses: number;
  reportHash: string;
  runnerValue: number;
  runnerVerdict: number;
  confirmReportHash: string;
  confirmValue: number;
  confirmVerdict: number;
  outcome: number;
  paid: { runner: bigint; confirmer: bigint; funder: bigint; fee: bigint } | null;
};

export type PBoard = { feeBps: number; jobs: PJob[]; credit: Record<string, bigint>; balance: Record<string, bigint>; log: { at: number; text: string }[] };

const bit = (table: typeof POST_BITS, key: string) => 1n << BigInt(table.find((b) => b.key === key)!.bit);
const S = (key: string) => bit(STEP_BITS, key);

export function newBoard(feeBps = 200): PBoard {
  return { feeBps, jobs: [], credit: {}, balance: { [P_FUNDER]: 500_000_000n }, log: [] };
}

export function verdictNum(claimed: number, value: number, tol: number, ran: boolean): number {
  if (!ran) return 3;
  return Math.abs(claimed - value) <= tol ? 1 : 2;
}

export function agrees(vA: number, a: number, vB: number, b: number, within: number) {
  if (vA !== vB) return false;
  if (vA === 3) return true;
  return Math.abs(a - b) <= within;
}

export function split(bounty: bigint, feeBps: number, confirmBps: number, confirmed: boolean) {
  const fee = (bounty * BigInt(feeBps)) / 10_000n;
  const share = confirmed ? (bounty * BigInt(confirmBps)) / 10_000n : 0n;
  return { fee, share, net: bounty - fee - share };
}

const validValue = (v: number) => Number.isInteger(v) && BigInt(v) <= MAX_ABS && BigInt(v) >= -MAX_ABS;

export function checkPost(b: PBoard, init: PInit, funder: string): bigint {
  let bits = 0n;
  const P = (k: string) => bit(POST_BITS, k);
  if (init.bounty <= 0n || init.bounty > MAX_BOUNTY) bits |= P("P_BAD_BOUNTY");
  if (!init.claimHash || init.claimHash === ZERO) bits |= P("P_EMPTY_CLAIM");
  if (!init.specHash || init.specHash === ZERO) bits |= P("P_EMPTY_SPEC");
  if (!validValue(init.claimValue)) bits |= P("P_BAD_VALUE");
  if (!(init.tolerance >= 0) || BigInt(Math.trunc(init.tolerance)) > MAX_ABS || !(init.agreeWithin >= 0) || BigInt(Math.trunc(init.agreeWithin)) > MAX_ABS) bits |= P("P_BAD_TOLERANCE");
  if (init.openWindow < 3600 || init.openWindow > 90 * 86400) bits |= P("P_BAD_OPEN_WINDOW");
  if (init.runWindow < 600 || init.runWindow > 30 * 86400) bits |= P("P_BAD_RUN_WINDOW");
  if (init.confirmBps > MAX_CONFIRM_BPS || init.confirmBps < 0) bits |= P("P_BAD_CONFIRM");
  if (init.confirmBps > 0 && (init.confirmWindow < 3600 || init.confirmWindow > 30 * 86400)) bits |= P("P_BAD_CONFIRM");
  if (init.reviewWindow < 3600 || init.reviewWindow > 14 * 86400) bits |= P("P_BAD_REVIEW_WINDOW");
  if ((b.balance[funder] ?? 0n) < init.bounty) bits |= P("P_BALANCE_LOW");
  return bits;
}

export function postJob(b: PBoard, funder: string, init: PInit, now: number): number {
  const bits = checkPost(b, init, funder);
  if (bits !== 0n) throw new PracticeRefusal("post", bits);
  b.balance[funder] = (b.balance[funder] ?? 0n) - init.bounty;
  const id = b.jobs.length + 1;
  b.jobs.push({
    ...init,
    confirmWindow: init.confirmBps > 0 ? init.confirmWindow : 0,
    id,
    funder,
    feeBps: b.feeBps,
    openUntil: now + init.openWindow,
    postedAt: now,
    status: "Open",
    runner: "",
    runBy: 0,
    confirmer: "",
    confirmBy: 0,
    reviewBy: 0,
    closedAt: 0,
    lapses: 0,
    reportHash: "",
    runnerValue: 0,
    runnerVerdict: 0,
    confirmReportHash: "",
    confirmValue: 0,
    confirmVerdict: 0,
    outcome: 0,
    paid: null,
  });
  b.log.push({ at: now, text: `Job #${id} posted with ${fmt(init.bounty)} USDG in escrow` });
  return id;
}

export class PracticeRefusal extends Error {
  constructor(
    readonly what: "post" | StepName,
    readonly bits: bigint,
  ) {
    super(`${what} refused (bits ${bits})`);
  }
}

export function checkStep(b: PBoard, id: number, actor: string, step: StepName, now: number, value = 0, reportHash = "x"): bigint {
  const j = b.jobs[id - 1];
  if (!j) return S("S_UNKNOWN_JOB");
  let bits = 0n;
  const s = j.status;
  const t = now;
  switch (step) {
    case "claim":
      if (s !== "Open") bits |= S("S_WRONG_STATUS");
      if (actor === j.funder) bits |= S("S_FUNDER_CANNOT");
      if (t > j.openUntil) bits |= S("S_TOO_LATE");
      break;
    case "unclaim":
      if (s !== "Claimed") bits |= S("S_WRONG_STATUS");
      if (actor !== j.runner) bits |= S("S_NOT_RUNNER");
      break;
    case "submit":
      if (s !== "Claimed") bits |= S("S_WRONG_STATUS");
      if (actor !== j.runner) bits |= S("S_NOT_RUNNER");
      if (s === "Claimed" && t > j.runBy) bits |= S("S_TOO_LATE");
      if (!reportHash || reportHash === ZERO) bits |= S("S_EMPTY_REPORT");
      if (!validValue(value)) bits |= S("S_BAD_VALUE");
      break;
    case "confirm":
      if (j.confirmBps === 0) bits |= S("S_NO_CONFIRM_NEEDED");
      if (s !== "Submitted") bits |= S("S_WRONG_STATUS");
      if (actor === j.funder) bits |= S("S_FUNDER_CANNOT");
      if (actor === j.runner) bits |= S("S_RUNNER_CANNOT");
      if (s === "Submitted" && j.confirmBps > 0 && t > j.confirmBy) bits |= S("S_TOO_LATE");
      if (!reportHash || reportHash === ZERO) bits |= S("S_EMPTY_REPORT");
      if (!validValue(value)) bits |= S("S_BAD_VALUE");
      break;
    case "accept":
      if (actor !== j.funder) bits |= S("S_NOT_FUNDER");
      if (s !== "Confirmed" && s !== "Contested" && s !== "Submitted") bits |= S("S_WRONG_STATUS");
      if (s === "Contested" && t > j.reviewBy) bits |= S("S_TOO_LATE");
      break;
    case "release":
      if (s === "Submitted") {
        if (t <= (j.confirmBps > 0 ? j.confirmBy : j.reviewBy)) bits |= S("S_TOO_EARLY");
      } else if (s === "Confirmed") {
        if (t <= j.reviewBy) bits |= S("S_TOO_EARLY");
      } else bits |= S("S_WRONG_STATUS");
      break;
    case "settle":
      if (s !== "Contested") bits |= S("S_WRONG_STATUS");
      else if (t <= j.reviewBy) bits |= S("S_TOO_EARLY");
      break;
    case "cancel":
      if (s !== "Open") bits |= S("S_WRONG_STATUS");
      if (actor !== j.funder) bits |= S("S_NOT_FUNDER");
      break;
    case "expire":
      if (s !== "Open") bits |= S("S_WRONG_STATUS");
      else if (t <= j.openUntil) bits |= S("S_TOO_EARLY");
      break;
    case "lapse":
      if (s !== "Claimed") bits |= S("S_WRONG_STATUS");
      else if (t <= j.runBy) bits |= S("S_TOO_EARLY");
      break;
    default:
      bits |= S("S_UNKNOWN_STEP");
  }
  return bits;
}

export function step(b: PBoard, id: number, actor: string, name: StepName, now: number, arg: { value?: number; ran?: boolean; reportHash?: string } = {}) {
  const bits = checkStep(b, id, actor, name, now, arg.value ?? 0, arg.reportHash ?? "x");
  if (bits !== 0n) throw new PracticeRefusal(name, bits);
  const j = b.jobs[id - 1];
  const ran = arg.ran ?? true;
  const note = (text: string) => b.log.push({ at: now, text: `Job #${id}: ${text}` });
  switch (name) {
    case "claim":
      j.status = "Claimed";
      j.runner = actor;
      j.runBy = now + j.runWindow;
      note("claimed");
      break;
    case "unclaim":
    case "lapse": {
      j.runner = "";
      j.runBy = 0;
      if (name === "lapse") j.lapses += 1;
      if (now <= j.openUntil) {
        j.status = "Open";
        note(name === "lapse" ? "claim lapsed, job reopened" : "given back by the runner");
      } else refund(b, j, 0n, 6, "Refunded", now);
      break;
    }
    case "submit":
      j.status = "Submitted";
      j.reportHash = arg.reportHash ?? "";
      j.runnerValue = ran ? arg.value ?? 0 : 0;
      j.runnerVerdict = verdictNum(j.claimValue, arg.value ?? 0, j.tolerance, ran);
      if (j.confirmBps > 0) j.confirmBy = now + j.confirmWindow;
      else j.reviewBy = now + j.reviewWindow;
      note("report submitted");
      break;
    case "confirm": {
      j.confirmer = actor;
      j.confirmReportHash = arg.reportHash ?? "";
      j.confirmValue = ran ? arg.value ?? 0 : 0;
      j.confirmVerdict = verdictNum(j.claimValue, arg.value ?? 0, j.tolerance, ran);
      const ok = agrees(j.runnerVerdict, j.runnerValue, j.confirmVerdict, j.confirmValue, j.agreeWithin);
      j.status = ok ? "Confirmed" : "Contested";
      j.reviewBy = now + j.reviewWindow;
      note(ok ? "second run agrees" : "second run disagrees: contested");
      break;
    }
    case "accept":
      pay(b, j, j.confirmer !== "", 1, now);
      break;
    case "release":
      pay(b, j, j.confirmer !== "", j.status === "Submitted" && j.confirmBps > 0 ? 3 : 2, now);
      break;
    case "settle":
      refund(b, j, (j.bounty * BigInt(j.confirmBps)) / 10_000n, 4, "Refunded", now);
      break;
    case "cancel":
      refund(b, j, 0n, 5, "Cancelled", now);
      break;
    case "expire":
      refund(b, j, 0n, 6, "Refunded", now);
      break;
  }
}

const add = (b: PBoard, who: string, v: bigint) => {
  if (v > 0n) b.credit[who] = (b.credit[who] ?? 0n) + v;
};

function pay(b: PBoard, j: PJob, confirmed: boolean, outcome: number, now: number) {
  const { fee, share, net } = split(j.bounty, j.feeBps, j.confirmBps, confirmed);
  const back = !confirmed && j.confirmBps > 0 ? (j.bounty * BigInt(j.confirmBps)) / 10_000n : 0n;
  j.status = "Paid";
  j.closedAt = now;
  j.outcome = outcome;
  j.paid = { runner: net - back, confirmer: share, funder: back, fee };
  add(b, j.runner, net - back);
  add(b, j.confirmer, share);
  add(b, j.funder, back);
  add(b, P_TREASURY, fee);
  b.log.push({ at: now, text: `Job #${j.id}: paid ${fmt(net - back)} USDG to the runner` });
}

function refund(b: PBoard, j: PJob, toConfirmer: bigint, outcome: number, status: StatusName, now: number) {
  j.status = status;
  j.closedAt = now;
  j.outcome = outcome;
  j.paid = { runner: 0n, confirmer: toConfirmer, funder: j.bounty - toConfirmer, fee: 0n };
  add(b, j.funder, j.bounty - toConfirmer);
  add(b, j.confirmer, toConfirmer);
  b.log.push({ at: now, text: `Job #${j.id}: ${fmt(j.bounty - toConfirmer)} USDG back to the funder` });
}

export function withdraw(b: PBoard, who: string): bigint {
  const v = b.credit[who] ?? 0n;
  if (v === 0n) throw new Error("Nothing to withdraw.");
  b.credit[who] = 0n;
  b.balance[who] = (b.balance[who] ?? 0n) + v;
  return v;
}

export const fmt = (v: bigint, decimals = 6) => {
  const neg = v < 0n;
  const a = neg ? -v : v;
  const whole = a / 10n ** BigInt(decimals);
  const frac = (a % 10n ** BigInt(decimals)).toString().padStart(decimals, "0").slice(0, 2);
  return `${neg ? "-" : ""}${whole.toLocaleString("en-US")}.${frac}`;
};

/** JSON with bigints as {"$n": "…"} so the board survives localStorage. */
export function saveBoard(b: PBoard): string {
  return JSON.stringify(b, (_, v) => (typeof v === "bigint" ? { $n: v.toString() } : v));
}

export function loadBoard(text: string | null): PBoard | null {
  if (!text) return null;
  try {
    const b = JSON.parse(text, (_, v) => (v && typeof v === "object" && typeof v.$n === "string" ? BigInt(v.$n) : v)) as PBoard;
    return Array.isArray(b.jobs) ? b : null;
  } catch {
    return null;
  }
}

export { STEP };
