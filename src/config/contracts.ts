import { isAddress } from "@/config/brand";

/*
 * Froniq's own contract on Robinhood Chain (chain 4663). Not deployed yet: the owner deploys it from /deploy (localhost only),
 * then pastes the address, block and creation tx here. Check it yourself: `npm run verify-deployment -- --board <address>
 * --board-tx <tx>` prints MATCH.
 *   board  FroniqJobBoard (+ internal library FroniqBountyMath, inlined): stablecoin bounties for rerun jobs of one research
 *          claim, claim -> submit report hash + value (verdict computed on chain) -> optional second-runner confirmation ->
 *          accept / release, refunds when a job is cancelled, expires or is contested, pull withdrawals, a receipt id per
 *          outcome. Fee fixed at deployment (<= 3 %), no admin, no upgrade.
 */
const DEPLOYED = {
  board: "",
  /** Block of the deployment transaction (log scans start here). */
  block: 0,
  /** Creation transaction. */
  tx: "",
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
