import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { expectedRuntime, verifyDeployment } from "./verify-lib.mjs";

const ART = JSON.parse(readFileSync(new URL("../src/lib/contracts/artifacts.json", import.meta.url), "utf8")).contracts;
const A = (n) => `0x${n.toString(16).padStart(40, "0")}`;
const BOARD = A(0xd35c);
const FEE_TO = A(0x7ea5);
const TX1 = `0x${"ab".repeat(32)}`;
const R = ART.FroniqJobBoard;
const word = (v) => `0x${BigInt(v).toString(16).padStart(64, "0")}`;
const ARGS = FEE_TO.slice(2).padStart(64, "0") + (100).toString(16).padStart(64, "0");

function chain(over = {}) {
  const codes = { [BOARD]: expectedRuntime(ART, FEE_TO, 100), ...over.codes };
  const txs = { [TX1]: { input: over.input ?? R.creation + ARGS, to: over.to ?? null, created: over.created ?? BOARD, status: over.status ?? "0x1" } };
  const calls = { "0xbf333f2c": word(over.bps ?? 100), "0xebd09054": word(over.recipient ?? FEE_TO) };
  return async (method, params) => {
    if (method === "eth_chainId") return over.chainId ?? "0x1237";
    if (method === "eth_getCode") return codes[params[0]] ?? "0x";
    if (method === "eth_call") return calls[params[0].data];
    if (method === "eth_getTransactionByHash") return txs[params[0]] ? { input: txs[params[0]].input, to: txs[params[0]].to } : null;
    if (method === "eth_getTransactionReceipt") return txs[params[0]] ? { status: txs[params[0]].status, contractAddress: txs[params[0]].created } : null;
    throw new Error(`unexpected ${method}`);
  };
}
const run = (over = {}, args = {}) => verifyDeployment({ board: BOARD, boardTx: TX1, rpc: chain(over), ART, ...args });

test("the board has exactly two immutables (FEE_RECIPIENT, FEE_BPS) and matches its own runtime", () => {
  const names = new Set(R.immutables.map((i) => i.name));
  assert.deepEqual([...names].sort(), ["FEE_BPS", "FEE_RECIPIENT"]);
  assert.ok(expectedRuntime(ART, FEE_TO, 100).startsWith("0x"));
});

test("a true deployment matches", async () => {
  const r = await run();
  assert.equal(r.ok, true, r.lines.join("\n"));
  assert.equal(r.feeBps, 100);
});

test("wrong chain, wrong code, wrong immutables or no tx fail", async () => {
  assert.equal((await run({ chainId: "0x1" })).ok, false);
  assert.equal((await run({ codes: { [BOARD]: "0x6000" } })).ok, false);
  assert.equal((await run({ codes: { [BOARD]: expectedRuntime(ART, A(9), 100) } })).ok, false);
  assert.equal((await run({}, { boardTx: undefined })).ok, false);
});

test("a fee above the cap or a fee with no recipient fails", async () => {
  assert.equal((await run({ bps: 501, codes: { [BOARD]: expectedRuntime(ART, FEE_TO, 501) } })).ok, false);
  assert.equal((await run({ recipient: A(0), codes: { [BOARD]: expectedRuntime(ART, A(0), 100) } })).ok, false);
});

test("creation tx must be this build with these args, succeed, create the board and have no recipient", async () => {
  assert.equal((await run({ input: R.creation + FEE_TO.slice(2).padStart(64, "0") + "0".repeat(64) })).ok, false);
  assert.equal((await run({ status: "0x0" })).ok, false);
  assert.equal((await run({ created: A(1) })).ok, false);
  assert.equal((await run({ to: A(2) })).ok, false);
});
