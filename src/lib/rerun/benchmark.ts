/*
 * Benchmark #1, the one rerun job Froniq runs for real today.
 *
 * Dataset: "Optical Recognition of Handwritten Digits", E. Alpaydin and C. Kaynak, 1998, UCI Machine Learning Repository,
 * https://doi.org/10.24432/C50P49 (licence CC BY 4.0). 8x8 blocks of 0..16 counts from 32x32 bitmaps; a fixed split chosen by
 * its authors: 3,823 training rows written by 30 people, 1,797 test rows written by 13 other people.
 *
 * Claims: the dataset's own description file (optdigits.names, section "Accuracy on the testing set with k-nn using Euclidean
 * distance as the metric") lists one test accuracy per k from 1 to 11. Each of those numbers is one claim a job can rerun.
 *
 * Pinned data: the sha256 of each file as downloaded from the UCI archive on 27 Nov 2026. A rerun refuses data that does not
 * hash to these values, so a changed upstream file can never be compared silently.
 */

export const BENCHMARK_ID = "optdigits-knn" as const;

export const DATASET = {
  title: "Optical Recognition of Handwritten Digits",
  authors: "E. Alpaydin, C. Kaynak",
  year: 1998,
  publisher: "UCI Machine Learning Repository",
  doi: "10.24432/C50P49",
  doiUrl: "https://doi.org/10.24432/C50P49",
  licence: "CC BY 4.0",
  page: "https://archive.ics.uci.edu/dataset/80/optical+recognition+of+handwritten+digits",
  files: {
    train: {
      name: "optdigits.tra",
      upstream: "https://archive.ics.uci.edu/ml/machine-learning-databases/optdigits/optdigits.tra",
      mirror: "/data/optdigits.tra",
      sha256: "e1b683cc211604fe8fd8c4417e6a69f31380e0c61d4af22e93cc21e9257ffedd",
      rows: 3823,
      bytes: 563639,
    },
    test: {
      name: "optdigits.tes",
      upstream: "https://archive.ics.uci.edu/ml/machine-learning-databases/optdigits/optdigits.tes",
      mirror: "/data/optdigits.tes",
      sha256: "6ebb3d2fee246a4e99363262ddf8a00a3c41bee6014c373ed9d9216ba7f651b8",
      rows: 1797,
      bytes: 264712,
    },
    names: {
      name: "optdigits.names",
      upstream: "https://archive.ics.uci.edu/ml/machine-learning-databases/optdigits/optdigits.names",
      mirror: "/data/optdigits.names",
      sha256: "3e82f7202d72a2b7dbdbc324c8c90fe8853164f5d6ab978a071357ad3de89f02",
    },
  },
  /** Class counts printed in optdigits.names section 9; the data stage checks the files against them. */
  classCounts: {
    train: [376, 389, 380, 389, 387, 376, 377, 387, 380, 382],
    test: [178, 182, 177, 183, 181, 182, 181, 179, 174, 180],
  },
  features: 64,
} as const;

export type FileKey = "train" | "test";

export type Claim = {
  id: string;
  k: number;
  /** The published value, in percent test accuracy. */
  value: number;
  where: string;
};

/** The eleven published numbers (optdigits.names, "Accuracy on the testing set with k-nn"). */
export const CLAIMS: Claim[] = [
  [1, 98.0],
  [2, 97.38],
  [3, 97.83],
  [4, 97.61],
  [5, 97.89],
  [6, 97.77],
  [7, 97.66],
  [8, 97.66],
  [9, 97.72],
  [10, 97.55],
  [11, 97.89],
].map(([k, value]) => ({ id: `k${k}`, k, value, where: `optdigits.names, k-NN test accuracy table, row k = ${k}` }));

export const claimById = (id: string) => CLAIMS.find((c) => c.id === id) ?? null;

/** Default tolerance: half a percentage point (about 9 of 1,797 test digits). */
export const DEFAULT_TOLERANCE = 0.5;
export const MAX_TOLERANCE = 5;

/**
 * The method, pinned. Changing any line here is a new code version (bump CODE.version): a report always names the version
 * it ran.
 */
export const CODE = {
  name: "froniq-knn",
  version: "1.0.0",
  path: "src/lib/rerun/knn.ts",
  method: "k-nearest neighbours, squared Euclidean distance on the 64 raw counts, trained on all 3,823 training rows",
  tieRule: "neighbours at equal distance: lower training row first; equal votes: the class whose nearest member ranks first",
  seed: 0,
  seedNote: "k-NN has no random step; the seed is recorded so every job spec has the same shape",
} as const;

/** What the original authors say about their own protocol (quoted from optdigits.names, section 5). */
export const PROTOCOL_NOTE =
  "The dataset authors write that they used half of the training file for training, a quarter for validation and a quarter for writer-dependent testing, with the test file as the actual quality measure. The published k-NN table does not say which training rows it used; this rerun uses all 3,823.";
