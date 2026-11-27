import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { POST_BITS, STATUS, STEP, STEP_BITS } from "./bits";

const LIB = readFileSync(new URL("../../../contracts/src/FroniqBountyMath.sol", import.meta.url), "utf8");
const BOARD = readFileSync(new URL("../../../contracts/src/FroniqJobBoard.sol", import.meta.url), "utf8");

test("every reason bit matches the Solidity constant", () => {
  const consts = new Map<string, number>();
  for (const m of LIB.matchAll(/uint256 internal constant (\w+) = 1 << (\d+);/g)) consts.set(m[1], Number(m[2]));
  const all = [...POST_BITS, ...STEP_BITS];
  assert.equal(all.length, consts.size);
  for (const w of all) assert.equal(consts.get(w.key), w.bit, w.key);
});

test("status names and step numbers follow the enums", () => {
  const status = BOARD.match(/enum Status \{([^}]+)\}/)?.[1] ?? "";
  assert.deepEqual(status.split(",").map((s) => s.trim()).filter(Boolean), [...STATUS]);
  const steps = (BOARD.match(/enum Step \{([^}]+)\}/)?.[1] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  for (const [name, n] of Object.entries(STEP)) assert.equal(steps[n].toLowerCase(), name, name);
});
