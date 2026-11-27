import { canonical, hashJson, hashText } from "@/lib/rerun/canonical";
import { BENCHMARK_ID, CODE, DATASET, DEFAULT_TOLERANCE, MAX_TOLERANCE, PROTOCOL_NOTE, claimById, type FileKey } from "@/lib/rerun/benchmark";
import { classCounts, knnAll, parseTable, scaledPercent, type Table } from "@/lib/rerun/knn";

/*
 * One RERUN JOB in five stages: environment -> data fetch -> run -> compare -> report.
 * The engine is the same on the server (/api/rerun) and in the browser (the "second run" on /run); only the environment and
 * the way files are loaded differ. Every stage writes log lines with a time offset; the report carries them.
 *
 * Two hashes:
 *   resultHash  keccak256 of the canonical RESULT (benchmark, claim, code version, data hashes, counts, confusion matrix). Two
 *               honest reruns of the same job produce the same resultHash, wherever they run.
 *   reportHash  keccak256 of the whole canonical report (adds environment, times and logs). This is what a runner submits
 *               to FroniqJobBoard and what /api/blobs stores.
 */

export const STAGES = ["environment", "data", "run", "compare", "report"] as const;
export type StageName = (typeof STAGES)[number];
export type StageState = "waiting" | "running" | "done" | "failed";
export type Verdict = "within" | "outside" | "not-run";

export type LogLine = { t: number; stage: StageName; level: "info" | "ok" | "warn" | "fail"; msg: string };

export type JobSpec = {
  v: 1;
  kind: "spec";
  benchmark: typeof BENCHMARK_ID;
  claimId: string;
  /** Tolerance in percentage points. */
  tolerance: number;
  code: { name: string; version: string; path: string; seed: number };
  data: { train: string; test: string };
};

export type Environment = { runtime: string; platform: string; cores: number | null; where: "server" | "browser" | "cli" };

export type Loaded = { text: string; source: "upstream" | "mirror"; url: string; note?: string };

export type Report = {
  v: 1;
  kind: "report";
  benchmark: typeof BENCHMARK_ID;
  specHash: string;
  claim: { id: string; k: number; value: number; unit: "% test accuracy"; where: string; dataset: string; doi: string };
  code: { name: string; version: string; path: string; method: string; tieRule: string; seed: number };
  data: Record<FileKey, { name: string; sha256: string; rows: number; source: "upstream" | "mirror"; url: string }>;
  environment: Environment;
  run: { k: number; correct: number; total: number; accuracy: number; scaled: number; perClass: number[]; confusion: number[]; allK: { k: number; correct: number; accuracy: number }[]; ms: number };
  compare: { claimed: number; rerun: number; difference: number; tolerance: number; verdict: Verdict; claimedScaled: number; rerunScaled: number; toleranceScaled: number };
  notes: string[];
  resultHash: string;
  startedAt: string;
  finishedAt: string;
  logs: LogLine[];
};

export type EngineHooks = {
  /** Loads one dataset file (upstream first, then the mirror; the caller decides how). */
  load: (key: FileKey) => Promise<Loaded>;
  sha256: (text: string) => Promise<string>;
  environment: () => Environment;
  onStage?: (stage: StageName, state: StageState) => void;
  onLog?: (line: LogLine) => void;
  onProgress?: (done: number, total: number) => void;
  /** Awaited between chunks of test rows (the browser yields to paint here). */
  pause?: () => Promise<void>;
  now?: () => number;
};

export class RerunError extends Error {
  constructor(
    message: string,
    readonly stage: StageName,
    readonly logs: LogLine[],
  ) {
    super(message);
  }
}

export function makeSpec(claimId: string, tolerance: number): JobSpec {
  return {
    v: 1,
    kind: "spec",
    benchmark: BENCHMARK_ID,
    claimId,
    tolerance,
    code: { name: CODE.name, version: CODE.version, path: CODE.path, seed: CODE.seed },
    data: { train: DATASET.files.train.sha256, test: DATASET.files.test.sha256 },
  };
}

export const specHashOf = (spec: JobSpec) => hashJson(spec);

/** The claim hash a funder escrows a bounty for: the claim itself, independent of tolerance and code. */
export function claimHashOf(claimId: string) {
  const c = claimById(claimId);
  if (!c) throw new Error("unknown claim");
  return hashJson({ v: 1, kind: "claim", benchmark: BENCHMARK_ID, id: c.id, k: c.k, value: c.value, where: c.where, doi: DATASET.doi });
}

export const toScaled = (percent: number) => Math.round(percent * 1_000_000);

/** Same rule as FroniqBountyMath.verdictOf on the scaled integers. */
export function verdictOf(claimedScaled: number, rerunScaled: number, toleranceScaled: number, ran = true): Verdict {
  if (!ran) return "not-run";
  return Math.abs(claimedScaled - rerunScaled) <= toleranceScaled ? "within" : "outside";
}

export function validTolerance(t: number) {
  return Number.isFinite(t) && t >= 0 && t <= MAX_TOLERANCE && Math.round(t * 100) === t * 100;
}

export async function runJob(claimId: string, tolerance: number = DEFAULT_TOLERANCE, hooks: EngineHooks): Promise<Report> {
  const now = hooks.now ?? (() => Date.now());
  const t0 = now();
  const logs: LogLine[] = [];
  const log = (stage: StageName, level: LogLine["level"], msg: string) => {
    const line = { t: now() - t0, stage, level, msg };
    logs.push(line);
    hooks.onLog?.(line);
  };
  const stage = (s: StageName, st: StageState) => hooks.onStage?.(s, st);
  let current: StageName = "environment";
  const fail = (msg: string): never => {
    log(current, "fail", msg);
    stage(current, "failed");
    throw new RerunError(msg, current, logs);
  };

  const claim = claimById(claimId);
  if (!claim) fail(`Unknown claim "${claimId}".`);
  if (!validTolerance(tolerance)) fail(`Tolerance must be 0 to ${MAX_TOLERANCE} percentage points, two decimals at most.`);
  const c = claim!;
  const spec = makeSpec(c.id, tolerance);
  const specHash = specHashOf(spec);

  // 1. environment
  stage("environment", "running");
  const env = hooks.environment();
  log("environment", "info", `runtime ${env.runtime} on ${env.platform}${env.cores ? `, ${env.cores} cores` : ""} (${env.where})`);
  log("environment", "info", `code ${CODE.name} ${CODE.version} (${CODE.path}), seed ${CODE.seed}`);
  log("environment", "info", `job spec ${specHash.slice(0, 18)}… claim ${c.id} (k = ${c.k}), tolerance ±${tolerance.toFixed(2)} pp`);
  stage("environment", "done");

  // 2. data fetch
  current = "data";
  stage("data", "running");
  const tables = {} as Record<FileKey, Table>;
  const data = {} as Report["data"];
  for (const key of ["train", "test"] as FileKey[]) {
    const f = DATASET.files[key];
    let got: Loaded;
    try {
      got = await hooks.load(key);
    } catch (e) {
      fail(`${f.name}: could not be loaded (${e instanceof Error ? e.message : String(e)}).`);
      throw e;
    }
    if (got.note) log("data", "warn", got.note);
    const sha = await hooks.sha256(got.text);
    if (sha !== f.sha256) fail(`${f.name}: sha256 ${sha.slice(0, 16)}… does not match the pinned ${f.sha256.slice(0, 16)}…`);
    log("data", "ok", `${f.name} from ${got.source} ${got.url} — sha256 ${sha.slice(0, 16)}… matches`);
    let t: Table;
    try {
      t = parseTable(got.text, DATASET.features);
    } catch (e) {
      fail(`${f.name}: ${e instanceof Error ? e.message : String(e)}`);
      throw e;
    }
    if (t.rows !== f.rows) fail(`${f.name}: ${t.rows} rows, the dataset page says ${f.rows}.`);
    const counts = classCounts(t);
    const want = DATASET.classCounts[key];
    if (counts.some((n, i) => n !== want[i])) fail(`${f.name}: class counts ${counts.join("/")} differ from the documented ${want.join("/")}.`);
    log("data", "ok", `${f.name}: ${t.rows} rows × ${DATASET.features} features, class counts match the documentation`);
    tables[key] = t;
    data[key] = { name: f.name, sha256: sha, rows: t.rows, source: got.source, url: got.url };
  }
  stage("data", "done");

  // 3. run
  current = "run";
  stage("run", "running");
  log("run", "info", `classifying ${tables.test.rows} test digits against ${tables.train.rows} training digits for k = 1…11`);
  const r0 = now();
  const res = await knnAll(tables.train, tables.test, 11, {
    every: 60,
    pause: async (done, total) => {
      hooks.onProgress?.(done, total);
      if (hooks.pause) await hooks.pause();
    },
  });
  const ms = now() - r0;
  const k = c.k;
  const correct = res.correct[k - 1];
  const scaled = scaledPercent(correct, res.total);
  const accuracy = scaled / 1_000_000;
  const confusion = res.confusion[k - 1];
  const perClass = Array.from({ length: 10 }, (_, cl) => {
    const row = confusion.slice(cl * 10, cl * 10 + 10);
    const n = row.reduce((a, b) => a + b, 0);
    return n ? scaledPercent(row[cl], n) / 1_000_000 : 0;
  });
  const allK = res.correct.map((n, i) => ({ k: i + 1, correct: n, accuracy: scaledPercent(n, res.total) / 1_000_000 }));
  log("run", "ok", `k = ${k}: ${correct} of ${res.total} correct = ${accuracy.toFixed(4)} % (${(ms / 1000).toFixed(2)} s)`);
  stage("run", "done");

  // 4. compare
  current = "compare";
  stage("compare", "running");
  const claimedScaled = toScaled(c.value);
  const toleranceScaled = toScaled(tolerance);
  const verdict = verdictOf(claimedScaled, scaled, toleranceScaled);
  const difference = (scaled - claimedScaled) / 1_000_000;
  log("compare", "info", `claimed ${c.value.toFixed(2)} %, rerun ${accuracy.toFixed(2)} %, difference ${difference >= 0 ? "+" : ""}${difference.toFixed(4)} pp`);
  log("compare", verdict === "within" ? "ok" : "warn", verdict === "within" ? `within ±${tolerance.toFixed(2)} pp` : `outside ±${tolerance.toFixed(2)} pp`);
  stage("compare", "done");

  // 5. report
  current = "report";
  stage("report", "running");
  const result = {
    benchmark: BENCHMARK_ID,
    claimId: c.id,
    code: `${CODE.name}@${CODE.version}`,
    train: data.train.sha256,
    test: data.test.sha256,
    k,
    correct,
    total: res.total,
    confusion,
  };
  const resultHash = hashJson(result);
  log("report", "ok", `result hash ${resultHash.slice(0, 18)}… (same for every honest rerun of this job)`);
  const report: Report = {
    v: 1,
    kind: "report",
    benchmark: BENCHMARK_ID,
    specHash,
    claim: { id: c.id, k: c.k, value: c.value, unit: "% test accuracy", where: c.where, dataset: `${DATASET.title} (${DATASET.authors}, ${DATASET.year})`, doi: DATASET.doi },
    code: { name: CODE.name, version: CODE.version, path: CODE.path, method: CODE.method, tieRule: CODE.tieRule, seed: CODE.seed },
    data,
    environment: env,
    run: { k, correct, total: res.total, accuracy, scaled, perClass, confusion, allK, ms: Math.round(ms) },
    compare: { claimed: c.value, rerun: accuracy, difference, tolerance, verdict, claimedScaled, rerunScaled: scaled, toleranceScaled },
    notes: [PROTOCOL_NOTE, "A rerun checks that the published number can be produced again from the published data with a stated method. It is not a review of the paper, and a difference is not a finding of misconduct."],
    resultHash,
    startedAt: new Date(t0).toISOString(),
    finishedAt: "",
    logs: [],
  };
  log("report", "ok", "report written");
  stage("report", "done");
  report.finishedAt = new Date(now()).toISOString();
  report.logs = logs;
  return report;
}

/** Hash of a whole report (what a runner submits on chain). */
export const reportHashOf = (r: Report) => hashText(canonical(r));

/** Recomputes the result hash from a report's own fields; true when the report is internally consistent. */
export function checkReport(r: Report): { resultOk: boolean; verdictOk: boolean } {
  const result = {
    benchmark: r.benchmark,
    claimId: r.claim.id,
    code: `${r.code.name}@${r.code.version}`,
    train: r.data.train.sha256,
    test: r.data.test.sha256,
    k: r.run.k,
    correct: r.run.correct,
    total: r.run.total,
    confusion: r.run.confusion,
  };
  const sum = r.run.confusion.reduce((a, b) => a + b, 0);
  const diag = Array.from({ length: 10 }, (_, i) => r.run.confusion[i * 11]).reduce((a, b) => a + b, 0);
  const resultOk = hashJson(result) === r.resultHash && sum === r.run.total && diag === r.run.correct && scaledPercent(r.run.correct, r.run.total) === r.run.scaled;
  const verdictOk = verdictOf(r.compare.claimedScaled, r.compare.rerunScaled, r.compare.toleranceScaled) === r.compare.verdict && r.compare.rerunScaled === r.run.scaled;
  return { resultOk, verdictOk };
}
