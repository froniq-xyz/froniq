# Froniq

Froniq checks whether a published research number can be produced again. A number in a paper is hard to check without rebuilding its code, its data and its environment; Froniq turns that work into a rerun job with five stages (environment, data fetch, run, compare, report) and a report that shows the original claim, the code and data versions, the rerun result, the difference, the tolerance, the verdict and every log line. Funders can escrow a USDG bounty for a rerun on Robinhood Chain; a runner submits the report hash, a second runner can confirm before payout, and the contract computes the verdict from the numbers.

Research deserves a second run. Reproducibility tools for Robinhood Chain.

## Read this before anything else

This repository is the working code behind https://froniq.xyz.

- **What runs today.** One benchmark, for real: the k-nearest-neighbour test accuracies published with the "Optical Recognition of Handwritten Digits" dataset (E. Alpaydin, C. Kaynak, 1998, UCI Machine Learning Repository, DOI 10.24432/C50P49). Pick one of the eleven published numbers and a tolerance; the job checks both data files against pinned sha256 hashes, reruns the classifier with fixed tie rules, compares, and writes a report. The same code runs on the server and in your browser, and the two result hashes are compared.
- **What our rerun found.** k = 1 gives 1,761 of 1,797 test digits = 97.9967 %, against the published 98.00 %. Nine of the eleven published numbers land within ±0.50 percentage points; k = 2 and k = 4 land just outside. The dataset authors say they trained on half of the training file in their experiments, and the published table does not say which rows; this rerun uses all 3,823 and every report says so.
- **The job board.** `FroniqJobBoard` escrows a USDG bounty per job, records the runner's report hash and number, computes the verdict, takes an optional second-runner confirmation, and pays or refunds by fixed rules. It is written and tested and live on Robinhood Chain at `0xa2d455f72a320bfe3ae40067d8067f2691f82c37` (1 % fee, verified source on Blockscout); the practice board with the same rules on play money stays available.
- **Live data.** Block, gas, the Chainlink ETH/USD feed and the USDG token (supply and code) are read from Robinhood Chain through the site's own rate-limited relay. Jobs are read from the live job board contract.
- **Planned, not built.** Intake of other papers, code and datasets; more benchmarks; attested hardware; a dispute process; confirmer reputation; token features.
- **What nothing here claims.** A rerun is not peer review, and a number outside tolerance is not a finding of misconduct. No language model is used anywhere in a rerun or a report. No promised value for $FRONIQ.

## Layout

| Path | What it is |
|---|---|
| `src/app/` | Pages (`/`, `/run`, `/jobs`, `/report`, `/method`, `/token`) and API routes (`/api/rerun`, `/api/blobs`, `/api/jobs`, `/api/chain`, `/api/rpc`). |
| `src/lib/rerun/` | The rerun engine: benchmark definition and pinned hashes, the k-NN code, the five stages, canonical JSON hashing, Node and browser loaders. |
| `src/lib/board/` | Reason bits of the contract, the practice board state machine, chain call encoders. |
| `src/lib/server/` | Server reruns, chain reads, content-addressed storage, rate limits. |
| `src/components/` | Interface: the job dashboard, the rerun console, report view, job board, wallet dialog. |
| `contracts/` | Solidity sources (`src/`) and Foundry tests (`test/`: unit, hostile tokens, fuzz, invariant, fork). |
| `public/data/` | The benchmark's data files (CC BY 4.0, from the UCI archive); used only when they hash to the pinned values. |
| `scripts/` | `verify-deployment` and the contract artifact builder. |

## Run the tests

Node.js 20 or newer.

```
npm install
npm run typecheck
npm test
```

Contracts use [Foundry](https://book.getfoundry.sh/):

```
cd contracts
bash setup.sh
forge test --no-match-contract Fork
```

The fork tests need a Robinhood Chain RPC: `forge test --match-contract Fork --fork-url <rpc> --evm-version cancun`.

### What was checked for this snapshot

2026-11-27 (UTC), Node.js 25.8.2, forge 1.5.1: `npm run typecheck` exit 0; `npm test` 44 pass / 0 fail (full reruns of claims k1 and k2 on the pinned data, tie rules, hash stability, tampered-report detection, reason-bit parity with the Solidity source, practice board payouts, storage, relay, rate limits, verify-deployment); `npm run build` 17 routes; `forge test` 38 unit, hostile-token and fuzz tests + 5 invariant tests passed (1,024 fuzz runs, 64 x 48 invariant calls); 3 fork tests passed against Robinhood Chain with the real USDG. An end-to-end run on an anvil fork of Robinhood Chain (chain id 4663) passed 7 of 7 steps with injected wallets: wallet dialog and network add, navbar width at 360 / 390 / 1440, a funder posted a 5 USDG bounty (real USDG bought on the real pool), a runner claimed and submitted a server rerun, a second runner confirmed with a rerun in its own browser, the job was released after the review window with credits of 4.40 / 0.50 / 0.10 USDG, and the runner withdrew; deployment gas 2,974,757. `verify-deployment` printed MATCH for the fork deployment and MISMATCH for a token address. Deployment check 2026-11-27: `verify-deployment` MATCH against the mainnet job board (runtime with its fee immutables and creation input, fee 100 bps). Not run: bounties on mainnet.

## Look at the site

```
npm install
npm run build
npm start
```

Open http://localhost:6920. Everything works with no configuration: reruns, reports, the practice board and live chain facts. Without `KV_REST_API_URL` and `KV_REST_API_TOKEN` stored reports live in one server instance's memory, and the site says so. Without `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` (32 hex) the wallet dialog shows WalletConnect as "Not configured on this site yet". You can also rerun from a terminal: `npm run rerun -- k1 0.5`.

## Contracts

| Contract | Address | Explorer |
|---|---|---|
| FroniqJobBoard (with the internal library FroniqBountyMath) | `0xa2d455f72a320bfe3ae40067d8067f2691f82c37` | [Blockscout](https://robinhoodchain.blockscout.com/address/0xa2d455f72a320bfe3ae40067d8067f2691f82c37) |

A funder posts a job: bounty token and amount, claim hash, job spec hash, the claimed value, the tolerance, an agreement margin, an open window, a run window, an optional second-run share (up to 30 %) with its window, a review window and optionally one named runner. A runner claims it and submits the report hash and the number it got; the board computes the verdict (within / outside tolerance, or not run). With a second run asked, a third address confirms with its own report and earns its share whatever it finds; agreement gives Confirmed, disagreement Contested. The funder may accept; otherwise the clock releases (to the runner) or settles (a contested job: confirmer paid, the rest refunded). Cancel, expiry and lapsed claims refund the funder. Payouts are credits withdrawn by their owner. The fee is fixed at deployment, at most 3 %, and taken only when a runner is paid. No owner or admin, no upgrade, not payable; fee-on-transfer tokens are refused; every refusal has a view that returns reason bits before anyone signs (`checkPost`, `checkStep`).

## Verify a deployment

```
npm run verify-deployment -- --board <address> --board-tx <creation tx>
```

For the live job board:

```
npm run verify-deployment -- --board 0xa2d455f72a320bfe3ae40067d8067f2691f82c37 --board-tx 0xa1e8dab2fb56ad9fe833eb708a4c53082c7b870ee62662e2c0ce628e22c7bd72
```

The script reads the fee settings from the contract, compares the bytecode on Robinhood Chain with the build in this repository, checks the creation transaction, and prints MATCH or the first difference.

## Add the network to your wallet

| Field | Value |
|---|---|
| Network | Robinhood Chain |
| Chain ID | 4663 |
| Currency | ETH |
| RPC | https://rpc.mainnet.chain.robinhood.com |
| Explorer | https://robinhoodchain.blockscout.com |

The site offers to add it when you connect.

## Data sources and limits

- UCI Machine Learning Repository: `optdigits.tra` (3,823 rows) and `optdigits.tes` (1,797 rows), each pinned by sha256 in `src/lib/rerun/benchmark.ts`. The server downloads them from the archive (8 seconds, 1 MB cap) and falls back to the copy in `public/data/`; the browser reads that copy. A file that does not match its hash stops the job.
- The eleven claims come from the dataset's own description file (`optdigits.names`).
- Robinhood Chain RPC (official endpoint, a public fallback): block, gas, contract reads. Chain facts are cached for about 10 seconds; when the chain does not answer, numbers show "…" or "—".
- Chainlink ETH/USD on Robinhood Chain; USDG at one fixed address (name "Global Dollar", 6 decimals), the only bounty token the site offers.
- Reports, job specs and claims are stored under the keccak256 of their canonical JSON for 30 days. The contract keeps only hashes and numbers.

## Token

$FRONIQ is the community token of Froniq on Robinhood Chain. Contract address: announced on https://froniq.xyz/token at launch. It has no promised value. Token features (more analysis quota, a lower fee on compute jobs) are Concept; bounties are paid in USDG and every feature works without the token.

## Deploy your own

1. Import the repository into a Next.js host (framework preset Next.js, root `./`).
2. Optional environment variables:

| Variable | What it is for | Format |
|---|---|---|
| `ROBINHOOD_RPC_URL` | Private RPC for server reads | `https://…` |
| `NEXT_PUBLIC_ROBINHOOD_RPC_URL` | Public RPC override for the browser | `https://…` |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | WalletConnect in the wallet dialog | 32 hex characters |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Shared store for reports and rate limits | REST URL and token |
| `STORE_KEY_PREFIX` | Key prefix in a shared store | text, default `froniq:` |

3. Point the domain at the host and check `/` (200), `/api/chain` (JSON with a block number) and `/api/rerun` (a report).
4. Contract: deploy `FroniqJobBoard(feeRecipient, feeBps)` with `feeBps` at most 300 from your own wallet (one creation transaction), put the address, block and transaction into `src/config/contracts.ts`, and run `npm run verify-deployment`.

## Contributing

Fork the repository, branch from `main`, and run `npm run typecheck`, `npm test` and `npm run build`, and `bash setup.sh && forge test` in `contracts/` before opening a pull request. A new benchmark needs pinned data hashes, a cited source for every claimed number and deterministic code with tests. For a bug, open an issue with the expected and actual behavior and minimal steps. Keep private keys, seed phrases and environment values out of issues.

## Security

Please do not open a public issue for a suspected vulnerability. Use GitHub private vulnerability reporting: open the **Security** tab of this repository and choose **Report a vulnerability**. The contract, the API routes (the rerun route, the store and the relay) and transaction building are in scope; wallets, RPC providers, explorers and launchpads are not. There is no bug bounty.

## Notices and license

This project's original code is released under the [MIT License](LICENSE). The benchmark data in `public/data/` is from the UCI Machine Learning Repository (E. Alpaydin, C. Kaynak, 1998) under CC BY 4.0. The self-hosted fonts Inter, Inter Tight and Geist Mono are under the SIL Open Font License (`src/fonts/OFL-*.txt`). Wallet logos in `public/wallets/` belong to their projects and are used only to identify the wallet. The Froniq name, logo and artwork belong to the project and are not licensed for reuse as a brand.
