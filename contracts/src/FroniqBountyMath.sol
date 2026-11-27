// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title FroniqBountyMath
/// @notice Pure helpers for FroniqJobBoard: payout split, verdict from numbers, agreement of two reruns, posting bounds,
/// reason bits and the receipt id. Internal functions only, so the library is inlined into the board (one deployment).
library FroniqBountyMath {
    /// @notice Hard ceiling for the platform fee (3 %). The board's own fee is fixed at deployment at or below this.
    uint16 internal constant MAX_FEE_BPS = 300;
    /// @notice Ceiling for the confirmer's share of one bounty (30 %).
    uint16 internal constant MAX_CONFIRM_BPS = 3_000;
    uint16 internal constant BPS = 10_000;

    /// @notice Values (claimed number, rerun number, tolerance) are integers scaled by 1e6: 98.00 % accuracy = 98_000_000.
    int64 internal constant MAX_ABS_VALUE = 1e15;
    uint64 internal constant MAX_TOLERANCE = 1e15;
    /// @notice Bounty ceiling (1e30 base units) keeps every product below uint256 overflow and rules out absurd posts.
    uint128 internal constant MAX_BOUNTY = 1e30;

    uint32 internal constant MIN_OPEN_WINDOW = 1 hours;
    uint32 internal constant MAX_OPEN_WINDOW = 90 days;
    uint32 internal constant MIN_RUN_WINDOW = 10 minutes;
    uint32 internal constant MAX_RUN_WINDOW = 30 days;
    uint32 internal constant MIN_CONFIRM_WINDOW = 1 hours;
    uint32 internal constant MAX_CONFIRM_WINDOW = 30 days;
    uint32 internal constant MIN_REVIEW_WINDOW = 1 hours;
    uint32 internal constant MAX_REVIEW_WINDOW = 14 days;

    // Verdicts, computed by the board from the submitted numbers (never typed in by the runner).
    uint8 internal constant V_WITHIN = 1;
    uint8 internal constant V_OUTSIDE = 2;
    uint8 internal constant V_NOT_RUN = 3;

    // ---------------------------------------------------------------------------------------------------------------
    // Reason bits of checkPost (a funder escrowing a bounty). 0 = the post would go through.
    // ---------------------------------------------------------------------------------------------------------------
    uint256 internal constant P_BAD_BOUNTY = 1 << 0;
    uint256 internal constant P_TOKEN_NO_CODE = 1 << 1;
    uint256 internal constant P_EMPTY_CLAIM = 1 << 2;
    uint256 internal constant P_EMPTY_SPEC = 1 << 3;
    uint256 internal constant P_BAD_VALUE = 1 << 4;
    uint256 internal constant P_BAD_TOLERANCE = 1 << 5;
    uint256 internal constant P_BAD_OPEN_WINDOW = 1 << 6;
    uint256 internal constant P_BAD_RUN_WINDOW = 1 << 7;
    uint256 internal constant P_BAD_CONFIRM = 1 << 8;
    uint256 internal constant P_BAD_REVIEW_WINDOW = 1 << 9;
    uint256 internal constant P_RUNNER_IS_FUNDER = 1 << 10;
    uint256 internal constant P_ALLOWANCE_LOW = 1 << 11;
    uint256 internal constant P_BALANCE_LOW = 1 << 12;
    uint256 internal constant P_ZERO_FUNDER = 1 << 13;

    // ---------------------------------------------------------------------------------------------------------------
    // Reason bits of checkStep (claim, unclaim, submit, confirm, accept, release, settle, cancel, expire, lapse).
    // ---------------------------------------------------------------------------------------------------------------
    uint256 internal constant S_UNKNOWN_JOB = 1 << 0;
    uint256 internal constant S_WRONG_STATUS = 1 << 1;
    uint256 internal constant S_NOT_FUNDER = 1 << 2;
    uint256 internal constant S_NOT_RUNNER = 1 << 3;
    uint256 internal constant S_FUNDER_CANNOT = 1 << 4;
    uint256 internal constant S_RUNNER_CANNOT = 1 << 5;
    uint256 internal constant S_NOT_DESIGNATED = 1 << 6;
    uint256 internal constant S_TOO_LATE = 1 << 7;
    uint256 internal constant S_TOO_EARLY = 1 << 8;
    uint256 internal constant S_EMPTY_REPORT = 1 << 9;
    uint256 internal constant S_BAD_VALUE = 1 << 10;
    uint256 internal constant S_NO_CONFIRM_NEEDED = 1 << 11;
    uint256 internal constant S_UNKNOWN_STEP = 1 << 12;

    /// @notice Splits a bounty: platform fee and confirmer share (both rounded down), the runner gets the rest.
    /// fee + confirmShare + net == bounty always. The confirmer share is zero when nobody confirmed.
    function split(uint256 bounty, uint16 feeBps, uint16 confirmBps, bool confirmed)
        internal
        pure
        returns (uint256 fee, uint256 confirmShare, uint256 net)
    {
        fee = (bounty * feeBps) / BPS;
        confirmShare = confirmed ? (bounty * confirmBps) / BPS : 0;
        net = bounty - fee - confirmShare;
    }

    /// @notice Share of the bounty a confirmer earns whatever they find (so nobody is paid to agree).
    function confirmShareOf(uint256 bounty, uint16 confirmBps) internal pure returns (uint256) {
        return (bounty * confirmBps) / BPS;
    }

    /// @notice |a - b| for the scaled values (both bounded by MAX_ABS_VALUE, so no overflow).
    function absDiff(int64 a, int64 b) internal pure returns (uint64) {
        int256 d = int256(a) - int256(b);
        return uint64(uint256(d < 0 ? -d : d));
    }

    /// @notice The verdict of one rerun: not run, or the rerun value within / outside the tolerance of the claimed value.
    function verdictOf(int64 claimed, int64 value, uint64 tolerance, bool ran) internal pure returns (uint8) {
        if (!ran) return V_NOT_RUN;
        return absDiff(claimed, value) <= tolerance ? V_WITHIN : V_OUTSIDE;
    }

    /// @notice Two reruns agree when they reach the same verdict and, when both ran, their values are at most
    /// `agreeWithin` apart.
    function agree(uint8 verdictA, int64 valueA, uint8 verdictB, int64 valueB, uint64 agreeWithin)
        internal
        pure
        returns (bool)
    {
        if (verdictA != verdictB) return false;
        if (verdictA == V_NOT_RUN) return true;
        return absDiff(valueA, valueB) <= agreeWithin;
    }

    function validValue(int64 v) internal pure returns (bool) {
        return v <= MAX_ABS_VALUE && v >= -MAX_ABS_VALUE;
    }

    /// @notice Bits for posting parameters that are out of range (token code is passed in by the board).
    function postBits(
        uint128 bounty,
        bool tokenHasCode,
        bytes32 claimHash,
        bytes32 specHash,
        int64 claimValue,
        uint64 tolerance,
        uint64 agreeWithin,
        uint32 openWindow,
        uint32 runWindow,
        uint16 confirmBps,
        uint32 confirmWindow,
        uint32 reviewWindow
    ) internal pure returns (uint256 bits) {
        if (bounty == 0 || bounty > MAX_BOUNTY) bits |= P_BAD_BOUNTY;
        if (!tokenHasCode) bits |= P_TOKEN_NO_CODE;
        if (claimHash == bytes32(0)) bits |= P_EMPTY_CLAIM;
        if (specHash == bytes32(0)) bits |= P_EMPTY_SPEC;
        if (!validValue(claimValue)) bits |= P_BAD_VALUE;
        if (tolerance > MAX_TOLERANCE || agreeWithin > MAX_TOLERANCE) bits |= P_BAD_TOLERANCE;
        if (openWindow < MIN_OPEN_WINDOW || openWindow > MAX_OPEN_WINDOW) bits |= P_BAD_OPEN_WINDOW;
        if (runWindow < MIN_RUN_WINDOW || runWindow > MAX_RUN_WINDOW) bits |= P_BAD_RUN_WINDOW;
        if (confirmBps > MAX_CONFIRM_BPS) bits |= P_BAD_CONFIRM;
        if (confirmBps > 0 && (confirmWindow < MIN_CONFIRM_WINDOW || confirmWindow > MAX_CONFIRM_WINDOW)) bits |= P_BAD_CONFIRM;
        if (reviewWindow < MIN_REVIEW_WINDOW || reviewWindow > MAX_REVIEW_WINDOW) bits |= P_BAD_REVIEW_WINDOW;
    }

    /// @notice The receipt id binds every fact of a closed job in one hash; anyone can recompute it from the job and the
    /// closing event, so a receipt shown off chain can be checked against the chain.
    function parties(uint256 jobId, address funder, address runner, address confirmer, address token)
        internal
        pure
        returns (bytes32)
    {
        return keccak256(abi.encode(jobId, funder, runner, confirmer, token));
    }

    function amounts(uint256 bounty, uint256 toRunner, uint256 toConfirmer, uint256 toFunder, uint256 fee)
        internal
        pure
        returns (bytes32)
    {
        return keccak256(abi.encode(bounty, toRunner, toConfirmer, toFunder, fee));
    }

    function receiptId(bytes32 partiesHash, bytes32 amountsHash, bytes32 reportHash, uint8 outcome)
        internal
        pure
        returns (bytes32)
    {
        return keccak256(abi.encode(partiesHash, amountsHash, reportHash, outcome));
    }
}
