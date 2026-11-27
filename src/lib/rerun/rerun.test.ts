import { test } from "node:test";
import assert from "node:assert/strict";
import { CLAIMS, DATASET } from "@/lib/rerun/benchmark";
import { checkReport, claimHashOf, makeSpec, reportHashOf, runJob, specHashOf, verdictOf, validTolerance, RerunError } from "@/lib/rerun/engine";
import { knnAll, parseTable, scaledPercent, vote } from "@/lib/rerun/knn";
import { nodeHooks } from "@/lib/rerun/node";

const offline = () => ({ ...nodeHooks("cli", false), pause: undefined });

test("parseTable refuses malformed rows", () => {
  assert.throws(() => parseTable("1,2,3\n", 64), /fields/);
  assert.throws(() => parseTable(`${"17,".repeat(64)}1\n`, 64), /above 16/);
  assert.throws(() => parseTable(`${"1,".repeat(64)}x\n`, 64), /not a small integer/);
  const t = parseTable(`${"1,".repeat(64)}3\r\n${"0,".repeat(64)}9\n`, 64);
  assert.equal(t.rows, 2);
  assert.deepEqual([...t.y], [3, 9]);
});

test("vote: majority, then the class whose nearest member ranks first", () => {
  assert.equal(vote([1, 2, 2], 3), 2);
  assert.equal(vote([1, 2, 2, 1], 4), 1);
  assert.equal(vote([5, 1, 1, 5], 4), 5);
  assert.equal(vote([7], 1), 7);
});

test("knnAll on a tiny fixture with an equal-distance tie keeps the lower training row", async () => {
  const train = parseTable(["0,0,1", "2,2,2", "0,0,3", "9,9,4"].join("\n"), 2);
  const test1 = parseTable(["1,1,2"].join("\n"), 2); // equal distance to rows 0 and 1 (2 each), row 0 wins
  const r = await knnAll(train, test1, 2);
  assert.equal(r.correct[0], 0); // predicted 1
  assert.equal(r.confusion[0][2 * 10 + 1], 1);
});

test("scaledPercent rounds half up in 1e-6 percent units", () => {
  assert.equal(scaledPercent(1761, 1797), 97996661);
  assert.equal(scaledPercent(1, 3), 33333333);
  assert.equal(scaledPercent(2, 3), 66666667);
  assert.equal(scaledPercent(5, 5), 100000000);
});

test("verdict uses the same rule as the contract (|a-b| <= tol)", () => {
  assert.equal(verdictOf(98_000_000, 98_500_000, 500_000), "within");
  assert.equal(verdictOf(98_000_000, 98_500_001, 500_000), "outside");
  assert.equal(verdictOf(98_000_000, 97_500_000, 500_000), "within");
  assert.equal(verdictOf(98_000_000, 0, 0, false), "not-run");
});

test("tolerance validation", () => {
  assert.ok(validTolerance(0.5));
  assert.ok(validTolerance(0));
  assert.ok(!validTolerance(5.01));
  assert.ok(!validTolerance(0.125));
  assert.ok(!validTolerance(Number.NaN));
});

test("spec and claim hashes are stable", () => {
  const a = specHashOf(makeSpec("k1", 0.5));
  assert.equal(a, specHashOf(makeSpec("k1", 0.5)));
  assert.notEqual(a, specHashOf(makeSpec("k1", 0.25)));
  assert.notEqual(claimHashOf("k1"), claimHashOf("k2"));
  assert.throws(() => claimHashOf("k12"));
});

test("full rerun of claim k1 on the pinned data reproduces 98.00 %", async () => {
  const r = await runJob("k1", 0.5, offline());
  assert.equal(r.data.train.sha256, DATASET.files.train.sha256);
  assert.equal(r.run.correct, 1761);
  assert.equal(r.run.total, 1797);
  assert.equal(r.run.scaled, 97996661);
  assert.equal(r.compare.verdict, "within");
  assert.deepEqual(checkReport(r), { resultOk: true, verdictOk: true });
  // every published k gets a number
  assert.equal(r.run.allK.length, CLAIMS.length);
  // a second honest run has the same result hash, a different report hash only if times differ
  const r2 = await runJob("k1", 0.5, offline());
  assert.equal(r2.resultHash, r.resultHash);
  assert.match(reportHashOf(r), /^0x[0-9a-f]{64}$/);
  // tampering with the confusion matrix is caught
  const bad = JSON.parse(JSON.stringify(r)) as typeof r;
  bad.run.confusion[0] -= 1;
  bad.run.confusion[1] += 1;
  assert.equal(checkReport(bad).resultOk, false);
});

test("claim k2 (97.38 %) lands outside ±0.50 pp with this method", async () => {
  const r = await runJob("k2", 0.5, offline());
  assert.equal(r.compare.verdict, "outside");
  assert.ok(r.compare.difference > 0.5);
});

test("a file that does not hash to the pinned value stops the job at the data stage", async () => {
  const hooks = { ...offline(), load: async () => ({ text: "0,".repeat(64) + "1\n", source: "mirror" as const, url: "x" }) };
  await assert.rejects(runJob("k1", 0.5, hooks), (e: unknown) => e instanceof RerunError && e.stage === "data");
});

test("unknown claim and bad tolerance are refused", async () => {
  await assert.rejects(runJob("k99", 0.5, offline()), RerunError);
  await assert.rejects(runJob("k1", 9, offline()), RerunError);
});
