// Runs one rerun job from a terminal: npm run rerun -- <claim k1..k11> [tolerance pp] [--offline] [--out report.json]
// Prints the stages, the verdict, the result hash and the report hash (the hash a runner submits to FroniqJobBoard).
import { writeFileSync } from "node:fs";
import { runJob, reportHashOf } from "../src/lib/rerun/engine";
import { nodeHooks } from "../src/lib/rerun/node";
import { canonical } from "../src/lib/rerun/canonical";

const args = process.argv.slice(2);
const claim = args.find((a) => /^k\d+$/.test(a)) ?? "k1";
const tol = Number(args.find((a) => /^\d+(\.\d+)?$/.test(a)) ?? "0.5");
const out = args.includes("--out") ? args[args.indexOf("--out") + 1] : null;
const hooks = { ...nodeHooks("cli", !args.includes("--offline")), onLog: (l: { t: number; stage: string; msg: string }) => console.log(`+${l.t}ms [${l.stage}] ${l.msg}`) };
const report = await runJob(claim, tol, hooks);
const hash = reportHashOf(report);
console.log(`\nverdict: ${report.compare.verdict} (claimed ${report.compare.claimed} %, rerun ${report.compare.rerun} %, tolerance ±${tol} pp)`);
console.log(`result hash: ${report.resultHash}\nreport hash: ${hash}\nvalue for submit(): ${report.run.scaled}`);
if (out) {
  writeFileSync(out, canonical(report));
  console.log(`report written to ${out}`);
}
