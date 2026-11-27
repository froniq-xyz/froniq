import { encodeFunctionData } from "viem";
import { BOARD_ABI, ERC20_WRITE_ABI } from "@/lib/abi";
import { CONTRACTS } from "@/config/contracts";
import { USDG } from "@/config/dex";
import { read } from "@/lib/client";
import type { StepName } from "@/lib/board/bits";
import { STEP } from "@/lib/board/bits";

/* Encoders and reads for FroniqJobBoard from the browser. Every write goes through the visitor's wallet. */

export type JobInitArgs = {
  token: `0x${string}`;
  bounty: bigint;
  claimHash: `0x${string}`;
  specHash: `0x${string}`;
  claimValue: bigint;
  tolerance: bigint;
  agreeWithin: bigint;
  openWindow: number;
  runWindow: number;
  confirmBps: number;
  confirmWindow: number;
  reviewWindow: number;
  designatedRunner: `0x${string}`;
};

export const board = () => CONTRACTS.board as `0x${string}`;

export const encPost = (init: JobInitArgs) => encodeFunctionData({ abi: BOARD_ABI, functionName: "postJob", args: [init] });
export const encApprove = (amount: bigint) => encodeFunctionData({ abi: ERC20_WRITE_ABI, functionName: "approve", args: [board(), amount] });
export const encWithdraw = (to: string) => encodeFunctionData({ abi: BOARD_ABI, functionName: "withdraw", args: [USDG.address, to] });

export function encStep(step: StepName, id: number, arg: { reportHash?: string; value?: bigint; ran?: boolean } = {}) {
  const jid = BigInt(id);
  if (step === "submit" || step === "confirm") return encodeFunctionData({ abi: BOARD_ABI, functionName: step, args: [jid, arg.reportHash, arg.value ?? 0n, arg.ran ?? true] });
  return encodeFunctionData({ abi: BOARD_ABI, functionName: step, args: [jid] });
}

export async function checkPostChain(init: JobInitArgs, funder: string): Promise<bigint> {
  return read<bigint>({ to: board(), abi: BOARD_ABI, fn: "checkPost", args: [init, funder] });
}

export async function checkStepChain(id: number, actor: string, step: StepName, value = 0n, reportHash = `0x${"11".repeat(32)}`): Promise<bigint> {
  return read<bigint>({ to: board(), abi: BOARD_ABI, fn: "checkStep", args: [BigInt(id), actor, STEP[step], value, reportHash] });
}

export async function creditOf(who: string): Promise<bigint> {
  return read<bigint>({ to: board(), abi: BOARD_ABI, fn: "credit", args: [USDG.address, who] });
}

export async function allowanceOf(who: string): Promise<bigint> {
  return read<bigint>({ to: USDG.address, abi: ERC20_WRITE_ABI, fn: "allowance", args: [who, board()] });
}

export async function usdgBalance(who: string): Promise<bigint> {
  return read<bigint>({ to: USDG.address, abi: [{ type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] }], fn: "balanceOf", args: [who] });
}
