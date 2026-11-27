import { test } from "node:test";
import assert from "node:assert/strict";
import { checkStep, newBoard, P_CONFIRMER, P_FUNDER, P_RUNNER, P_TREASURY, postJob, PracticeRefusal, saveBoard, loadBoard, step, withdraw, type PInit } from "./practice";
import { namesOf, STEP_BITS } from "./bits";

const T0 = 1_800_000_000;
const init = (confirmBps = 0): PInit => ({
  bounty: 100_000_000n,
  claimHash: "0xc1",
  specHash: "0x5e",
  claimId: "k1",
  claimValue: 98_000_000,
  tolerance: 500_000,
  agreeWithin: 10_000,
  openWindow: 7 * 86400,
  runWindow: 86400,
  confirmBps,
  confirmWindow: confirmBps ? 2 * 86400 : 0,
  reviewWindow: 3 * 86400,
});

test("no confirmation: accept pays the runner minus the 2 % fee (same numbers as the forge test)", () => {
  const b = newBoard(200);
  const id = postJob(b, P_FUNDER, init(), T0);
  step(b, id, P_RUNNER, "claim", T0);
  step(b, id, P_RUNNER, "submit", T0, { value: 98_000_000, reportHash: "0xr" });
  assert.equal(b.jobs[0].runnerVerdict, 1);
  step(b, id, P_FUNDER, "accept", T0 + 1);
  assert.equal(withdraw(b, P_RUNNER), 98_000_000n);
  assert.equal(withdraw(b, P_TREASURY), 2_000_000n);
});

test("confirmation agrees: 88 / 10 / 2 split after the review window", () => {
  const b = newBoard(200);
  const id = postJob(b, P_FUNDER, init(1000), T0);
  step(b, id, P_RUNNER, "claim", T0);
  step(b, id, P_RUNNER, "submit", T0, { value: 98_000_000, reportHash: "0xr" });
  step(b, id, P_CONFIRMER, "confirm", T0 + 10, { value: 98_005_000, reportHash: "0xr2" });
  assert.equal(b.jobs[0].status, "Confirmed");
  assert.throws(() => step(b, id, P_CONFIRMER, "release", T0 + 100), PracticeRefusal);
  step(b, id, P_CONFIRMER, "release", T0 + 10 + 3 * 86400 + 1);
  assert.equal(b.credit[P_RUNNER], 88_000_000n);
  assert.equal(b.credit[P_CONFIRMER], 10_000_000n);
  assert.equal(b.credit[P_TREASURY], 2_000_000n);
});

test("contested then settled: confirmer paid, rest refunded", () => {
  const b = newBoard(200);
  const id = postJob(b, P_FUNDER, init(1000), T0);
  step(b, id, P_RUNNER, "claim", T0);
  step(b, id, P_RUNNER, "submit", T0, { value: 98_000_000, reportHash: "0xr" });
  step(b, id, P_CONFIRMER, "confirm", T0, { value: 97_000_000, reportHash: "0xr2" });
  assert.equal(b.jobs[0].status, "Contested");
  const late = T0 + 3 * 86400 + 1;
  const bits = checkStep(b, id, P_FUNDER, "accept", late);
  assert.deepEqual(namesOf(bits, STEP_BITS).map((w) => w.key), ["S_TOO_LATE"]);
  step(b, id, P_RUNNER, "settle", late);
  assert.equal(b.credit[P_CONFIRMER], 10_000_000n);
  assert.equal(b.credit[P_FUNDER], 90_000_000n);
  assert.equal(b.credit[P_RUNNER] ?? 0n, 0n);
});

test("unconfirmed release returns the confirm share to the funder", () => {
  const b = newBoard(200);
  const id = postJob(b, P_FUNDER, init(1000), T0);
  step(b, id, P_RUNNER, "claim", T0);
  step(b, id, P_RUNNER, "submit", T0, { value: 98_000_000, reportHash: "0xr" });
  step(b, id, P_FUNDER, "release", T0 + 2 * 86400 + 1);
  assert.equal(b.credit[P_RUNNER], 88_000_000n);
  assert.equal(b.credit[P_FUNDER], 10_000_000n);
  assert.equal(b.jobs[0].outcome, 3);
});

test("lapse reopens; the funder can never claim; board survives storage", () => {
  const b = newBoard(200);
  const id = postJob(b, P_FUNDER, init(), T0);
  assert.throws(() => step(b, id, P_FUNDER, "claim", T0), PracticeRefusal);
  step(b, id, P_RUNNER, "claim", T0);
  step(b, id, P_FUNDER, "lapse", T0 + 86400 + 1);
  assert.equal(b.jobs[0].status, "Open");
  assert.equal(b.jobs[0].lapses, 1);
  const again = loadBoard(saveBoard(b))!;
  assert.equal(again.jobs[0].bounty, 100_000_000n);
  assert.equal(again.balance[P_FUNDER], 400_000_000n);
});
