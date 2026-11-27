import { decodeFunctionResult, encodeFunctionData } from "viem";
import { allowPublic, tooMany } from "@/lib/guard";
import { getStore } from "@/lib/server/store";
import { CONTRACTS, boardLive } from "@/config/contracts";
import { BOARD_ABI } from "@/lib/abi";
import { memo, multicall, rpc } from "@/lib/server/chainread";
import { bad, fail, ok } from "@/lib/server/respond";
import { STATUS } from "@/lib/board/bits";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/*
 * Jobs on FroniqJobBoard, newest first (at most 60), read with getJob through Multicall3 and cached for 3 s per page.
 * ?id=<n> answers one job. Nothing here comes from a database: every field is the contract's own storage.
 */

type RawJob = Record<string, unknown>;

const read = memo(3_000, async (key: string) => {
  const [kind, arg] = key.split(":");
  const countRaw = await rpc<string>("eth_call", [{ to: CONTRACTS.board, data: encodeFunctionData({ abi: BOARD_ABI, functionName: "jobCount" }) }, "latest"]);
  const count = Number(BigInt(countRaw));
  const fee = await rpc<string>("eth_call", [{ to: CONTRACTS.board, data: encodeFunctionData({ abi: BOARD_ABI, functionName: "FEE_BPS" }) }, "latest"]);
  const ids = kind === "one" ? [Number(arg)].filter((n) => n >= 1 && n <= count) : Array.from({ length: Math.min(60, count) }, (_, i) => count - i);
  const raw = await multicall(ids.map((id) => ({ to: CONTRACTS.board, data: encodeFunctionData({ abi: BOARD_ABI, functionName: "getJob", args: [BigInt(id)] }) })));
  const jobs = ids.flatMap((id, i) => {
    const r = raw[i];
    if (!r) return [];
    const j = decodeFunctionResult({ abi: BOARD_ABI, functionName: "getJob", data: r as `0x${string}` }) as RawJob;
    return [{ id, ...j, status: STATUS[Number(j.status)] ?? "None" }];
  });
  return { count, feeBps: Number(BigInt(fee)), board: CONTRACTS.board, jobs, readAt: Date.now() };
});

export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "jobs", 60, 1500))) return tooMany();
  if (!boardLive()) return ok({ count: 0, feeBps: null, board: null, jobs: [], deployed: false, readAt: Date.now() }, 60);
  const id = new URL(request.url).searchParams.get("id"); // ?n=<counter> from the board only varies the CDN key
  if (id !== null && !/^\d{1,9}$/.test(id)) return bad("id must be a job number.");
  try {
    return ok({ deployed: true, ...(await read(id ? `one:${id}` : "all:")) }, 3);
  } catch (e) {
    return fail(e);
  }
}
