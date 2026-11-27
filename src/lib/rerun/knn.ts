/*
 * The rerun code of benchmark #1 (froniq-knn 1.0.0). Plain TypeScript, no dependencies, the same file runs on the server and
 * in the visitor's browser. Deterministic: integer distances, explicit tie rules (see CODE.tieRule in benchmark.ts).
 */

export type Table = { rows: number; features: number; x: Uint8Array; y: Uint8Array };

/** Parses one optdigits file: each line is 64 integers 0..16 and a class 0..9, comma separated. Throws on anything else. */
export function parseTable(text: string, features = 64): Table {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  const x = new Uint8Array(lines.length * features);
  const y = new Uint8Array(lines.length);
  lines.forEach((line, r) => {
    const parts = line.split(",");
    if (parts.length !== features + 1) throw new Error(`row ${r + 1}: ${parts.length} fields, expected ${features + 1}`);
    for (let j = 0; j <= features; j++) {
      const s = parts[j].trim();
      if (!/^\d{1,2}$/.test(s)) throw new Error(`row ${r + 1}, field ${j + 1}: "${s.slice(0, 8)}" is not a small integer`);
      const v = Number(s);
      if (j < features) {
        if (v > 16) throw new Error(`row ${r + 1}, field ${j + 1}: ${v} is above 16`);
        x[r * features + j] = v;
      } else {
        if (v > 9) throw new Error(`row ${r + 1}: class ${v} is above 9`);
        y[r] = v;
      }
    }
  });
  return { rows: lines.length, features, x, y };
}

export function classCounts(t: Table): number[] {
  const c = new Array(10).fill(0);
  for (let i = 0; i < t.rows; i++) c[t.y[i]]++;
  return c;
}

/**
 * Indices of the `kmax` nearest training rows of one test row, nearest first. Equal distances keep the lower training row
 * first (strict comparison while inserting).
 */
export function nearest(train: Table, test: Table, row: number, kmax: number, outIdx: Int32Array, outDist: Int32Array) {
  const f = train.features;
  const q = row * f;
  let filled = 0;
  for (let i = 0; i < train.rows; i++) {
    const b = i * f;
    let d = 0;
    for (let j = 0; j < f; j++) {
      const e = test.x[q + j] - train.x[b + j];
      d += e * e;
    }
    if (filled === kmax && d >= outDist[kmax - 1]) continue;
    let p = filled < kmax ? filled++ : kmax - 1;
    while (p > 0 && outDist[p - 1] > d) {
      outDist[p] = outDist[p - 1];
      outIdx[p] = outIdx[p - 1];
      p--;
    }
    outDist[p] = d;
    outIdx[p] = i;
  }
}

/** Majority vote among the first k neighbours; equal votes go to the class whose nearest member ranks first. */
export function vote(labels: ArrayLike<number>, k: number): number {
  const count = new Array(10).fill(0);
  const first = new Array(10).fill(Infinity);
  for (let i = 0; i < k; i++) {
    const c = labels[i];
    count[c]++;
    if (first[c] === Infinity) first[c] = i;
  }
  let best = -1;
  for (let c = 0; c < 10; c++) {
    if (count[c] === 0) continue;
    if (best < 0 || count[c] > count[best] || (count[c] === count[best] && first[c] < first[best])) best = c;
  }
  return best;
}

export type KnnResult = {
  kmax: number;
  total: number;
  /** correct[k - 1] = test rows classified correctly with k neighbours. */
  correct: number[];
  /** confusion[k - 1][truth * 10 + predicted]. */
  confusion: number[][];
};

/**
 * Classifies every test row for k = 1..kmax in one pass. `pause` is awaited every `every` rows so a browser can paint and
 * report progress; on the server it can be omitted.
 */
export async function knnAll(
  train: Table,
  test: Table,
  kmax: number,
  opts: { every?: number; pause?: (done: number, total: number) => Promise<void> | void } = {},
): Promise<KnnResult> {
  if (train.features !== test.features) throw new Error("train and test have different widths");
  if (kmax < 1 || kmax > train.rows) throw new Error("bad k");
  const idx = new Int32Array(kmax);
  const dist = new Int32Array(kmax);
  const labels = new Uint8Array(kmax);
  const correct = new Array(kmax).fill(0);
  const confusion = Array.from({ length: kmax }, () => new Array(100).fill(0));
  const every = opts.every ?? 0;
  for (let r = 0; r < test.rows; r++) {
    nearest(train, test, r, kmax, idx, dist);
    for (let i = 0; i < kmax; i++) labels[i] = train.y[idx[i]];
    const truth = test.y[r];
    for (let k = 1; k <= kmax; k++) {
      const p = vote(labels, k);
      if (p === truth) correct[k - 1]++;
      confusion[k - 1][truth * 10 + p]++;
    }
    if (every > 0 && opts.pause && (r + 1) % every === 0) await opts.pause(r + 1, test.rows);
  }
  if (opts.pause) await opts.pause(test.rows, test.rows);
  return { kmax, total: test.rows, correct, confusion };
}

/** Accuracy in percent, scaled by 1e6 and rounded half up (the unit the contract stores: 98.00 % = 98_000_000). */
export function scaledPercent(correct: number, total: number): number {
  return Math.floor((correct * 100_000_000 * 2 + total) / (2 * total));
}
