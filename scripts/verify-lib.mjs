// Checks behind scripts/verify-deployment.mjs, free of I/O so they can be tested with a fake chain.
//
// How it decides that an address runs this repository's FroniqJobBoard:
//   - The board has two immutables, FEE_RECIPIENT (address) and FEE_BPS (uint16), set from its two constructor arguments. Their
//     values are read from the contract's own getters and must be sane (FEE_BPS <= 300; a recipient whenever FEE_BPS > 0).
//   - Runtime code is compared byte for byte with src/lib/contracts/artifacts.json after writing those two values into the
//     immutables' byte ranges (`npm run contracts:artifacts -- --check` proves the file is a fresh forge build).
//   - The creation transaction is required (no tx => FAIL, never MATCH). It must have succeeded, created exactly the address
//     checked, have no recipient, and carry exactly this build's creation code followed by abi.encode(FEE_RECIPIENT, FEE_BPS).
// Every check fails closed: an RPC error, an empty or malformed answer is a FAIL, never a skip.

export const CHAIN_ID = 4663;
export const NAME = "FroniqJobBoard";
export const MAX_FEE_BPS = 300;
const SEL_FEE_BPS = "0xbf333f2c"; // FEE_BPS()
const SEL_FEE_RECIPIENT = "0xebd09054"; // FEE_RECIPIENT()

const isAddr = (v) => typeof v === "string" && /^0x[0-9a-fA-F]{40}$/.test(v);
const isHex = (v) => typeof v === "string" && /^0x([0-9a-fA-F]{2})*$/.test(v);
const isTx = (v) => typeof v === "string" && /^0x[0-9a-fA-F]{64}$/.test(v);
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const wordAddr = (addr) => addr.toLowerCase().replace(/^0x/, "").padStart(64, "0");
const wordUint = (n) => BigInt(n).toString(16).padStart(64, "0");

/** This build's runtime with the two immutables written in (hex, with 0x), or null when the artifact does not have them. */
export function expectedRuntime(ART, recipient, bps) {
  const a = ART[NAME];
  if (!a) return null;
  const imm = a.immutables;
  const names = new Set(imm.map((i) => i.name));
  if (imm.length === 0 || names.size !== 2 || !names.has("FEE_RECIPIENT") || !names.has("FEE_BPS") || imm.some((i) => i.length !== 32)) return null;
  let hex = a.runtime.slice(2);
  for (const i of imm) {
    const w = i.name === "FEE_RECIPIENT" ? wordAddr(recipient) : wordUint(bps);
    hex = hex.slice(0, i.start * 2) + w + hex.slice((i.start + i.length) * 2);
  }
  return `0x${hex}`;
}

/** True when `code` is this build's runtime with these immutables. */
export function match(ART, code, recipient, bps) {
  const want = expectedRuntime(ART, recipient, bps);
  return want !== null && String(code).toLowerCase() === want;
}

/** input: { board, boardTx, rpc, ART }. Returns { ok, lines, feeBps, feeRecipient }. */
export async function verifyDeployment({ board, boardTx, rpc, ART }) {
  const lines = [];
  let failed = false;
  const ok = (m) => lines.push(`OK   ${m}`);
  const fail = (m) => {
    failed = true;
    lines.push(`FAIL ${m}`);
  };
  let feeBps = null;
  let feeRecipient = null;
  const done = () => ({ ok: !failed, lines, feeBps, feeRecipient });

  try {
    const id = await rpc("eth_chainId", []);
    if (Number(BigInt(id)) !== CHAIN_ID) {
      fail(`chain id ${id}, expected ${CHAIN_ID}`);
      return done();
    }
    ok(`chain id ${CHAIN_ID} (Robinhood Chain)`);
  } catch (e) {
    fail(`chain id unreadable: ${e.message}`);
    return done();
  }
  if (!isAddr(board)) {
    fail("give --board <address>");
    return done();
  }
  try {
    const [b, r] = await Promise.all([rpc("eth_call", [{ to: board, data: SEL_FEE_BPS }, "latest"]), rpc("eth_call", [{ to: board, data: SEL_FEE_RECIPIENT }, "latest"])]);
    if (!isHex(b) || b.length !== 66 || !isHex(r) || r.length !== 66) throw new Error("FEE_BPS() / FEE_RECIPIENT() did not answer one word each");
    feeBps = Number(BigInt(b));
    feeRecipient = `0x${r.slice(26)}`;
    if (BigInt(r) >> 160n !== 0n) throw new Error("FEE_RECIPIENT() is not an address");
    if (feeBps > MAX_FEE_BPS) fail(`FEE_BPS ${feeBps} is above ${MAX_FEE_BPS}`);
    else if (feeBps > 0 && /^0x0{40}$/.test(feeRecipient)) fail("FEE_BPS > 0 with no fee recipient");
    else ok(`fee ${feeBps} bps (${(feeBps / 100).toFixed(2)} %) credited to ${feeRecipient}`);
  } catch (e) {
    fail(`${NAME}: fee settings unreadable: ${e.message}`);
    return done();
  }
  try {
    const c = await rpc("eth_getCode", [board, "latest"]);
    if (!isHex(c) || c.length <= 2) throw new Error(`no code at ${board}`);
    if (match(ART, c, feeRecipient, feeBps)) ok(`${NAME} at ${board}: runtime matches this build with these fee settings`);
    else fail(`${NAME} at ${board}: runtime differs from this build`);
  } catch (e) {
    fail(`${NAME}: ${e.message}`);
  }
  if (!isTx(boardTx)) {
    fail(`${NAME}: no valid creation tx given; runtime alone is not a full match`);
    return done();
  }
  try {
    const [t, rc] = await Promise.all([rpc("eth_getTransactionByHash", [boardTx]), rpc("eth_getTransactionReceipt", [boardTx])]);
    const want = (ART[NAME].creation + wordAddr(feeRecipient) + wordUint(feeBps)).toLowerCase();
    if (!t || !rc) fail(`${NAME}: creation tx ${boardTx} not found`);
    else if (rc.status !== "0x1") fail(`${NAME}: creation tx failed`);
    else if (!same(rc.contractAddress, board)) fail(`${NAME}: tx created ${rc.contractAddress}, not ${board}`);
    else if (t.to) fail(`${NAME}: tx has a recipient, not a deployment`);
    else if (String(t.input).toLowerCase() === want) ok(`${NAME}: creation input is exactly this build's creation code + abi.encode(FEE_RECIPIENT, FEE_BPS)`);
    else fail(`${NAME}: creation input differs from this build + abi.encode(FEE_RECIPIENT, FEE_BPS)`);
  } catch (e) {
    fail(`${NAME}: creation tx unreadable: ${e.message}`);
  }
  return done();
}
