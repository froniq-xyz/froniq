import { isAddress } from "@/config/brand";

/*
 * Froniq's own contract on Robinhood Chain (chain 4663). Deployed 27 Nov 2026 by the owner (fee 100 bps = 1 % to the deployer);
 * address, block and creation tx below. Check it yourself: `npm run verify-deployment -- --board <address>
 * --board-tx <tx>` prints MATCH.
 *   board  FroniqJobBoard (+ internal library FroniqBountyMath, inlined): stablecoin bounties for rerun jobs of one research
 *          claim, claim -> submit report hash + value (verdict computed on chain) -> optional second-runner confirmation ->
 *          accept / release, refunds when a job is cancelled, expires or is contested, pull withdrawals, a receipt id per
 *          outcome. Fee fixed at deployment (<= 3 %), no admin, no upgrade.
 */
const DEPLOYED = {
  board: "0xa2d455f72a320bfe3ae40067d8067f2691f82c37",
  /** Block of the deployment transaction (log scans start here). */
  block: 124237249,
  /** Creation transaction. */
  tx: "0xa1e8dab2fb56ad9fe833eb708a4c53082c7b870ee62662e2c0ce628e22c7bd72",
};

/**
 * Local tests only: NEXT_PUBLIC_FRONIQ_TEST_CONTRACTS='{"board":"0x…","block":1}' at build time points a second build at a
 * contract on an anvil chain. Never set it on Vercel.
 */
function testOverride(): typeof DEPLOYED | null {
  const raw = process.env.NEXT_PUBLIC_FRONIQ_TEST_CONTRACTS;
  if (!raw) return null;
  try {
    const v = { ...DEPLOYED, ...(JSON.parse(raw) as Partial<typeof DEPLOYED>) };
    return isAddress(v.board) ? v : null;
  } catch {
    return null;
  }
}

export const CONTRACTS = testOverride() ?? DEPLOYED;
export const boardLive = () => isAddress(CONTRACTS.board);
export const CONTRACT_NAME = "FroniqJobBoard" as const;
