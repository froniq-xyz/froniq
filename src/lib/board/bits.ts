/*
 * Reason bits of FroniqJobBoard (contracts/src/FroniqBountyMath.sol), with plain words. bits.test.ts reads the Solidity file
 * and fails when a value here drifts from the contract.
 */

export type BitWord = { bit: number; key: string; label: string; help: string };

export const POST_BITS: BitWord[] = [
  { bit: 0, key: "P_BAD_BOUNTY", label: "Bounty out of range", help: "The bounty must be above zero and below the board's ceiling." },
  { bit: 1, key: "P_TOKEN_NO_CODE", label: "Token has no code", help: "The payment token address is not a contract." },
  { bit: 2, key: "P_EMPTY_CLAIM", label: "No claim", help: "The job needs the hash of the claim it reruns." },
  { bit: 3, key: "P_EMPTY_SPEC", label: "No job spec", help: "The job needs the hash of its spec (code version, data hashes, seed)." },
  { bit: 4, key: "P_BAD_VALUE", label: "Claimed value out of range", help: "The claimed number is outside the range the board stores." },
  { bit: 5, key: "P_BAD_TOLERANCE", label: "Tolerance out of range", help: "The tolerance or the agreement margin is too large." },
  { bit: 6, key: "P_BAD_OPEN_WINDOW", label: "Open window out of range", help: "Between 1 hour and 90 days." },
  { bit: 7, key: "P_BAD_RUN_WINDOW", label: "Run window out of range", help: "Between 10 minutes and 30 days." },
  { bit: 8, key: "P_BAD_CONFIRM", label: "Confirmation settings out of range", help: "Confirm share at most 30 %, confirm window 1 hour to 30 days." },
  { bit: 9, key: "P_BAD_REVIEW_WINDOW", label: "Review window out of range", help: "Between 1 hour and 14 days." },
  { bit: 10, key: "P_RUNNER_IS_FUNDER", label: "You named yourself as runner", help: "A funder cannot rerun their own job." },
  { bit: 11, key: "P_ALLOWANCE_LOW", label: "Allowance too low", help: "Approve the board for the bounty first." },
  { bit: 12, key: "P_BALANCE_LOW", label: "Balance too low", help: "The wallet holds less than the bounty." },
  { bit: 13, key: "P_ZERO_FUNDER", label: "No funder", help: "The funder address is empty." },
];

export const STEP_BITS: BitWord[] = [
  { bit: 0, key: "S_UNKNOWN_JOB", label: "No such job", help: "There is no job with this number." },
  { bit: 1, key: "S_WRONG_STATUS", label: "Wrong stage", help: "The job is not at the stage this step needs." },
  { bit: 2, key: "S_NOT_FUNDER", label: "Funder only", help: "Only the wallet that posted the bounty can do this." },
  { bit: 3, key: "S_NOT_RUNNER", label: "Runner only", help: "Only the runner who claimed the job can do this." },
  { bit: 4, key: "S_FUNDER_CANNOT", label: "Not the funder", help: "The funder cannot rerun or confirm their own job." },
  { bit: 5, key: "S_RUNNER_CANNOT", label: "Not the runner", help: "The confirmation must come from a second, different runner." },
  { bit: 6, key: "S_NOT_DESIGNATED", label: "Another runner is named", help: "The funder named one runner for this job." },
  { bit: 7, key: "S_TOO_LATE", label: "Too late", help: "The deadline for this step has passed." },
  { bit: 8, key: "S_TOO_EARLY", label: "Too early", help: "The window for this step has not ended yet." },
  { bit: 9, key: "S_EMPTY_REPORT", label: "No report hash", help: "Submit the hash of the report." },
  { bit: 10, key: "S_BAD_VALUE", label: "Value out of range", help: "The rerun number is outside the range the board stores." },
  { bit: 11, key: "S_NO_CONFIRM_NEEDED", label: "No confirmation asked", help: "This job did not ask for a second run." },
  { bit: 12, key: "S_UNKNOWN_STEP", label: "Unknown step", help: "The step number is not one the board knows." },
];

export function namesOf(bits: bigint | number, table: BitWord[]): BitWord[] {
  const b = BigInt(bits);
  return table.filter((w) => (b >> BigInt(w.bit)) & 1n);
}

/** Step numbers of checkStep(...). */
export const STEP = { claim: 1, unclaim: 2, submit: 3, confirm: 4, accept: 5, release: 6, settle: 7, cancel: 8, expire: 9, lapse: 10 } as const;
export type StepName = keyof typeof STEP;

/** Job status names in the order of the contract's Status enum. */
export const STATUS = ["None", "Open", "Claimed", "Submitted", "Confirmed", "Contested", "Paid", "Refunded", "Cancelled"] as const;
export type StatusName = (typeof STATUS)[number];

/** Verdict numbers computed by the board. */
export const VERDICT: Record<number, string> = { 0: "—", 1: "Within tolerance", 2: "Outside tolerance", 3: "Could not run" };

/** Receipt outcomes in JobPaid / JobRefunded. */
export const OUTCOME: Record<number, string> = {
  1: "Accepted by the funder",
  2: "Released after the review window",
  3: "Released without a confirmation (confirm share returned)",
  4: "Contested and settled (confirmer paid, rest refunded)",
  5: "Cancelled by the funder (refunded)",
  6: "Expired unclaimed (refunded)",
};
