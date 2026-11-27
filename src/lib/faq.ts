/* Questions shown on the home page and /method, also in FAQ structured data. Plain answers, no promises. */
export const FAQ = [
  {
    q: "What does Froniq actually rerun today?",
    a: "One benchmark, for real: the k-nearest-neighbour test accuracies published with the Optical Recognition of Handwritten Digits dataset (UCI, 1998). Pick one of the eleven published numbers, set a tolerance, and the job fetches the data, checks its sha256, reruns the classifier and compares. Other papers are Concept until their runner exists.",
  },
  {
    q: "Does a failed rerun mean the paper is wrong?",
    a: "No. Outside tolerance means this rerun, with this pinned code and data, did not land within the tolerance of the published number. The method may differ from what the authors did (the report says how), and a difference is never a finding of misconduct.",
  },
  {
    q: "Why would two reruns give the same answer?",
    a: "The code is deterministic and the data is pinned by hash, so an honest rerun of the same job produces the same result hash anywhere. The run page lets you run the job on the server and again in your own browser and compares the two hashes.",
  },
  {
    q: "Who pays the runner, and when?",
    a: "A funder escrows a USDG bounty on FroniqJobBoard. The runner submits the report hash and the number; the contract computes the verdict. The bounty pays the same whatever the verdict. With a second run asked, a different runner confirms first; disagreement goes to the funder, and if the funder does not accept, the bounty is refunded after the review window, minus the confirmer's share.",
  },
  {
    q: "Do I need the token or a wallet?",
    a: "No. Running a job, reading a report and the practice board need neither. A wallet is needed only to post or claim a real bounty on Robinhood Chain. Token features are Concept.",
  },
  {
    q: "Is the job board contract live?",
    a: "Yes. FroniqJobBoard is live on Robinhood Chain at 0xa2d455f72a320bfe3ae40067d8067f2691f82c37, with a 1 % fee taken only when a runner is paid. It is written and tested (unit, fuzz, invariant and fork tests against the real USDG). The practice board on play money keeps the same rules.",
  },
];
