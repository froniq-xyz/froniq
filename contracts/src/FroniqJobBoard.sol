// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FroniqBountyMath as M} from "./FroniqBountyMath.sol";

interface IFroniqERC20 {
    function balanceOf(address) external view returns (uint256);
    function allowance(address, address) external view returns (uint256);
}

/// @title FroniqJobBoard
/// @notice Bounties for rerunning one research claim. A funder escrows a stablecoin bounty for a RERUN JOB: one claimed
/// number (for example a published test accuracy), a tolerance and the hash of the job spec (paper, code version, dataset
/// hashes, seed). A runner claims the job, reruns it and submits the hash of its report with the number it got; the board
/// computes the verdict itself (within / outside tolerance, or not run). Optionally a second, independent runner confirms
/// before anything is released.
///
/// Settlement rules (all on chain, all with a view that explains a refusal before anyone signs):
/// - Open job: the funder may cancel (full refund); after the open window anyone may expire it (full refund).
/// - Claimed job: the runner must submit before its run deadline; after it anyone may lapse the claim (job reopens, or is
///   refunded when the open window has passed). The runner may also give the job back.
/// - Submitted job, no confirmation asked: the funder may accept at once; after the review window anyone may release.
///   The bounty pays the same whatever the verdict, so nobody is paid to say "reproduced".
/// - Submitted job, confirmation asked: a third address (not funder, not runner) reruns and confirms before the confirm
///   deadline. It earns the confirm share whatever it finds. Agreement -> Confirmed (accept or release as above).
///   Disagreement -> Contested: the funder may accept (runner paid) during the review window, otherwise anyone may settle
///   after it (confirmer paid, the rest refunded to the funder, the runner gets nothing). No confirmation before the
///   deadline -> anyone may release to the runner without the confirm share, which returns to the funder.
///
/// Money rules: escrow per job only, exact amount measured (fee-on-transfer tokens refused); outcomes become credits that
/// their owner withdraws (pull payments); platform fee FEE_BPS fixed at deployment (<= 3 %), taken only when a runner is
/// paid, never from refunds; no admin, no pause over other people's jobs, no upgrade, not payable, no native ETH.
contract FroniqJobBoard {
    // =========================================================================================================
    // Types
    // =========================================================================================================

    enum Status {
        None,
        Open,
        Claimed,
        Submitted,
        Confirmed,
        Contested,
        Paid,
        Refunded,
        Cancelled
    }

    enum Step {
        None,
        Claim,
        Unclaim,
        Submit,
        Confirm,
        Accept,
        Release,
        Settle,
        Cancel,
        Expire,
        Lapse
    }

    // Receipt outcomes (events + receipt id).
    uint8 internal constant OUT_ACCEPTED = 1;
    uint8 internal constant OUT_RELEASED = 2;
    uint8 internal constant OUT_UNCONFIRMED = 3;
    uint8 internal constant OUT_CONTESTED_REFUND = 4;
    uint8 internal constant OUT_CANCELLED = 5;
    uint8 internal constant OUT_EXPIRED = 6;

    struct JobInit {
        address token;
        uint128 bounty;
        bytes32 claimHash;
        bytes32 specHash;
        int64 claimValue;
        uint64 tolerance;
        uint64 agreeWithin;
        uint32 openWindow;
        uint32 runWindow;
        uint16 confirmBps;
        uint32 confirmWindow;
        uint32 reviewWindow;
        address designatedRunner;
    }

    struct Job {
        // terms (fixed at posting)
        address funder;
        uint16 feeBps;
        uint16 confirmBps;
        uint32 runWindow;
        uint32 confirmWindow;
        address token;
        uint32 reviewWindow;
        uint64 openUntil;
        address designatedRunner;
        uint128 bounty;
        int64 claimValue;
        uint64 tolerance;
        uint64 agreeWithin;
        bytes32 claimHash;
        bytes32 specHash;
        // progress
        Status status;
        uint8 runnerVerdict;
        uint8 confirmVerdict;
        uint16 lapses;
        address runner;
        uint64 runBy;
        address confirmer;
        uint64 confirmBy;
        uint64 reviewBy;
        uint64 postedAt;
        uint64 closedAt;
        int64 runnerValue;
        int64 confirmValue;
        bytes32 reportHash;
        bytes32 confirmReportHash;
        bytes32 receipt;
    }

    // =========================================================================================================
    // Storage
    // =========================================================================================================

    /// @notice Platform fee in basis points, fixed at deployment (<= 300), taken only from payouts to runners.
    uint16 public immutable FEE_BPS;
    /// @notice Address credited with the platform fee, fixed at deployment.
    address public immutable FEE_RECIPIENT;

    uint64 public jobCount;
    mapping(uint256 => Job) internal _jobs;
    mapping(address => uint256[]) internal _jobsOfFunder;
    mapping(address => uint256[]) internal _jobsOfRunner;

    /// @notice Withdrawable credit per token and account.
    mapping(address => mapping(address => uint256)) public credit;
    /// @notice Escrowed (jobs not closed) per token.
    mapping(address => uint256) public escrowed;
    /// @notice Credited but not yet withdrawn, per token.
    mapping(address => uint256) public credited;

    uint256 private _lock = 1;

    // =========================================================================================================
    // Events (the job board, reports and receipts are built from these)
    // =========================================================================================================

    event JobPosted(
        uint256 indexed jobId,
        address indexed funder,
        address indexed token,
        uint128 bounty,
        bytes32 claimHash,
        bytes32 specHash,
        int64 claimValue,
        uint64 tolerance,
        uint16 confirmBps,
        uint64 openUntil,
        address designatedRunner
    );
    event JobClaimed(uint256 indexed jobId, address indexed runner, uint64 runBy);
    event JobUnclaimed(uint256 indexed jobId, address indexed runner, bool lapsed, bool reopened);
    event ReportSubmitted(
        uint256 indexed jobId, address indexed runner, bytes32 reportHash, int64 value, uint8 verdict, uint64 deadline
    );
    event ReportConfirmed(
        uint256 indexed jobId, address indexed confirmer, bytes32 reportHash, int64 value, uint8 verdict, bool agrees, uint64 reviewBy
    );
    event JobPaid(
        uint256 indexed jobId,
        address indexed runner,
        address indexed confirmer,
        address token,
        uint256 bounty,
        uint256 toRunner,
        uint256 toConfirmer,
        uint256 toFunder,
        uint256 fee,
        uint8 outcome,
        bytes32 receipt
    );
    event JobRefunded(
        uint256 indexed jobId,
        address indexed funder,
        address indexed confirmer,
        address token,
        uint256 toFunder,
        uint256 toConfirmer,
        uint8 outcome,
        bytes32 receipt
    );
    event Withdrawn(address indexed account, address indexed token, address to, uint256 amount);

    // =========================================================================================================
    // Errors
    // =========================================================================================================

    error BadFee();
    error PostRefused(uint256 bits);
    error StepRefused(uint256 bits);
    error FeeOnTransfer(uint256 expected, uint256 received);
    error TransferFailed();
    error NothingToWithdraw();
    error ZeroAddress();
    error Reentrancy();

    modifier nonReentrant() {
        if (_lock != 1) revert Reentrancy();
        _lock = 2;
        _;
        _lock = 1;
    }

    /// @param feeRecipient credited with the platform fee (may be zero only when feeBps is zero)
    /// @param feeBps platform fee in basis points, at most 300
    constructor(address feeRecipient, uint16 feeBps) {
        if (feeBps > M.MAX_FEE_BPS) revert BadFee();
        if (feeBps > 0 && feeRecipient == address(0)) revert BadFee();
        FEE_BPS = feeBps;
        FEE_RECIPIENT = feeRecipient;
    }

    // =========================================================================================================
    // Funder
    // =========================================================================================================

    /// @notice Escrow a bounty for one rerun job. The exact bounty is pulled from the caller and measured.
    function postJob(JobInit calldata init) external nonReentrant returns (uint256 jobId) {
        uint256 bits = checkPost(init, msg.sender);
        if (bits != 0) revert PostRefused(bits);
        jobId = ++jobCount;
        Job storage j = _jobs[jobId];
        j.funder = msg.sender;
        j.token = init.token;
        j.bounty = init.bounty;
        j.feeBps = FEE_BPS;
        j.confirmBps = init.confirmBps;
        j.runWindow = init.runWindow;
        j.confirmWindow = init.confirmBps > 0 ? init.confirmWindow : 0;
        j.reviewWindow = init.reviewWindow;
        j.openUntil = uint64(block.timestamp) + init.openWindow;
        j.designatedRunner = init.designatedRunner;
        j.claimValue = init.claimValue;
        j.tolerance = init.tolerance;
        j.agreeWithin = init.agreeWithin;
        j.claimHash = init.claimHash;
        j.specHash = init.specHash;
        j.postedAt = uint64(block.timestamp);
        j.status = Status.Open;
        escrowed[init.token] += init.bounty;
        _jobsOfFunder[msg.sender].push(jobId);

        uint256 before = IFroniqERC20(init.token).balanceOf(address(this));
        _safeTransferFrom(init.token, msg.sender, address(this), init.bounty);
        uint256 received = IFroniqERC20(init.token).balanceOf(address(this)) - before;
        if (received != init.bounty) revert FeeOnTransfer(init.bounty, received);

        _emitPosted(jobId);
    }

    /// @notice Funder: withdraw an open job nobody has claimed. Full refund.
    function cancel(uint256 jobId) external {
        _require(jobId, Step.Cancel, 0, bytes32(0));
        _refund(jobId, 0, OUT_CANCELLED, Status.Cancelled);
    }

    /// @notice Funder: pay the runner now (Submitted, Confirmed or Contested).
    function accept(uint256 jobId) external {
        _require(jobId, Step.Accept, 0, bytes32(0));
        Job storage j = _jobs[jobId];
        _pay(jobId, j.confirmer != address(0), OUT_ACCEPTED);
    }

    // =========================================================================================================
    // Runner and confirmer
    // =========================================================================================================

    /// @notice Take an open job. The run deadline starts now.
    function claim(uint256 jobId) external {
        _require(jobId, Step.Claim, 0, bytes32(0));
        Job storage j = _jobs[jobId];
        j.status = Status.Claimed;
        j.runner = msg.sender;
        j.runBy = uint64(block.timestamp) + j.runWindow;
        _jobsOfRunner[msg.sender].push(jobId);
        emit JobClaimed(jobId, msg.sender, j.runBy);
    }

    /// @notice Runner: give a claimed job back before submitting. It reopens (or is refunded if the open window passed).
    function unclaim(uint256 jobId) external {
        _require(jobId, Step.Unclaim, 0, bytes32(0));
        _dropRunner(jobId, false);
    }

    /// @notice Runner: submit the report hash and the number the rerun produced (`ran` false = could not run).
    /// The verdict is computed here from the claimed value and the tolerance.
    function submit(uint256 jobId, bytes32 reportHash, int64 value, bool ran) external {
        _require(jobId, Step.Submit, value, reportHash);
        Job storage j = _jobs[jobId];
        j.status = Status.Submitted;
        j.reportHash = reportHash;
        j.runnerValue = ran ? value : int64(0);
        j.runnerVerdict = M.verdictOf(j.claimValue, value, j.tolerance, ran);
        uint64 deadline;
        if (j.confirmBps > 0) {
            j.confirmBy = uint64(block.timestamp) + j.confirmWindow;
            deadline = j.confirmBy;
        } else {
            j.reviewBy = uint64(block.timestamp) + j.reviewWindow;
            deadline = j.reviewBy;
        }
        emit ReportSubmitted(jobId, msg.sender, reportHash, j.runnerValue, j.runnerVerdict, deadline);
    }

    /// @notice Second runner: confirm a submitted report with an independent rerun. Paid the confirm share whatever it finds.
    function confirm(uint256 jobId, bytes32 reportHash, int64 value, bool ran) external {
        _require(jobId, Step.Confirm, value, reportHash);
        Job storage j = _jobs[jobId];
        j.confirmer = msg.sender;
        j.confirmReportHash = reportHash;
        j.confirmValue = ran ? value : int64(0);
        j.confirmVerdict = M.verdictOf(j.claimValue, value, j.tolerance, ran);
        bool agrees = M.agree(j.runnerVerdict, j.runnerValue, j.confirmVerdict, j.confirmValue, j.agreeWithin);
        j.status = agrees ? Status.Confirmed : Status.Contested;
        j.reviewBy = uint64(block.timestamp) + j.reviewWindow;
        emit ReportConfirmed(jobId, msg.sender, reportHash, j.confirmValue, j.confirmVerdict, agrees, j.reviewBy);
    }

    // =========================================================================================================
    // Anyone (the clock)
    // =========================================================================================================

    /// @notice After the review window (Submitted without confirmation, or Confirmed) or after the confirm deadline with no
    /// confirmation: pay the runner.
    function release(uint256 jobId) external {
        _require(jobId, Step.Release, 0, bytes32(0));
        Job storage j = _jobs[jobId];
        _pay(jobId, j.confirmer != address(0), j.status == Status.Submitted && j.confirmBps > 0 ? OUT_UNCONFIRMED : OUT_RELEASED);
    }

    /// @notice After the review window of a Contested job the funder did not accept: confirmer paid, the rest refunded.
    function settle(uint256 jobId) external {
        _require(jobId, Step.Settle, 0, bytes32(0));
        Job storage j = _jobs[jobId];
        _refund(jobId, M.confirmShareOf(j.bounty, j.confirmBps), OUT_CONTESTED_REFUND, Status.Refunded);
    }

    /// @notice After the open window of a job nobody claimed: full refund to the funder.
    function expire(uint256 jobId) external {
        _require(jobId, Step.Expire, 0, bytes32(0));
        _refund(jobId, 0, OUT_EXPIRED, Status.Refunded);
    }

    /// @notice After the run deadline of a claimed job without a report: the claim lapses (reopens, or refunds if late).
    function lapse(uint256 jobId) external {
        _require(jobId, Step.Lapse, 0, bytes32(0));
        _dropRunner(jobId, true);
    }

    /// @notice Withdraw everything credited to the caller in one token to `to`.
    function withdraw(address token, address to) external nonReentrant returns (uint256 amount) {
        if (to == address(0)) revert ZeroAddress();
        amount = credit[token][msg.sender];
        if (amount == 0) revert NothingToWithdraw();
        credit[token][msg.sender] = 0;
        credited[token] -= amount;
        _safeTransfer(token, to, amount);
        emit Withdrawn(msg.sender, token, to, amount);
    }

    // =========================================================================================================
    // Views: reason bits before anyone signs
    // =========================================================================================================

    /// @notice Reason bits for `funder` posting `init` now (0 = it would go through, allowance and balance included).
    function checkPost(JobInit calldata init, address funder) public view returns (uint256 bits) {
        bits = M.postBits(
            init.bounty,
            init.token.code.length > 0,
            init.claimHash,
            init.specHash,
            init.claimValue,
            init.tolerance,
            init.agreeWithin,
            init.openWindow,
            init.runWindow,
            init.confirmBps,
            init.confirmWindow,
            init.reviewWindow
        );
        if (funder == address(0)) bits |= M.P_ZERO_FUNDER;
        if (init.designatedRunner != address(0) && init.designatedRunner == funder) bits |= M.P_RUNNER_IS_FUNDER;
        if (funder != address(0)) {
            (bool okA, uint256 allowance) =
                _readUint(init.token, abi.encodeCall(IFroniqERC20.allowance, (funder, address(this))));
            if (!okA || allowance < init.bounty) bits |= M.P_ALLOWANCE_LOW;
            (bool okB, uint256 balance) = _readUint(init.token, abi.encodeCall(IFroniqERC20.balanceOf, (funder)));
            if (!okB || balance < init.bounty) bits |= M.P_BALANCE_LOW;
        }
    }

    /// @notice Reason bits for `actor` taking `step` on `jobId` now (0 = allowed). Steps: 1 claim, 2 unclaim, 3 submit,
    /// 4 confirm, 5 accept, 6 release, 7 settle, 8 cancel, 9 expire, 10 lapse. For submit/confirm pass the value and a
    /// non-zero report hash.
    function checkStep(uint256 jobId, address actor, uint8 step, int64 value, bytes32 reportHash)
        external
        view
        returns (uint256)
    {
        if (step == 0 || step > uint8(Step.Lapse)) return M.S_UNKNOWN_STEP;
        return _stepBits(jobId, actor, Step(step), value, reportHash);
    }

    /// @notice What the runner would receive if paid now, with and without a confirmer.
    function quote(uint256 jobId) external view returns (uint256 fee, uint256 confirmShare, uint256 net) {
        Job storage j = _jobs[jobId];
        return M.split(j.bounty, j.feeBps, j.confirmBps, j.confirmBps > 0);
    }

    function getJob(uint256 jobId) external view returns (Job memory) {
        return _jobs[jobId];
    }

    function jobsOfFunder(address funder) external view returns (uint256[] memory) {
        return _jobsOfFunder[funder];
    }

    function jobsOfRunner(address runner) external view returns (uint256[] memory) {
        return _jobsOfRunner[runner];
    }

    // =========================================================================================================
    // Internals
    // =========================================================================================================

    function _require(uint256 jobId, Step step, int64 value, bytes32 reportHash) internal view {
        uint256 bits = _stepBits(jobId, msg.sender, step, value, reportHash);
        if (bits != 0) revert StepRefused(bits);
    }

    function _stepBits(uint256 jobId, address actor, Step step, int64 value, bytes32 reportHash)
        internal
        view
        returns (uint256 bits)
    {
        Job storage j = _jobs[jobId];
        if (j.status == Status.None) return M.S_UNKNOWN_JOB;
        uint256 t = block.timestamp;
        Status s = j.status;
        if (step == Step.Claim) {
            if (s != Status.Open) bits |= M.S_WRONG_STATUS;
            if (actor == j.funder) bits |= M.S_FUNDER_CANNOT;
            if (j.designatedRunner != address(0) && actor != j.designatedRunner) bits |= M.S_NOT_DESIGNATED;
            if (t > j.openUntil) bits |= M.S_TOO_LATE;
        } else if (step == Step.Unclaim) {
            if (s != Status.Claimed) bits |= M.S_WRONG_STATUS;
            if (actor != j.runner) bits |= M.S_NOT_RUNNER;
        } else if (step == Step.Submit) {
            if (s != Status.Claimed) bits |= M.S_WRONG_STATUS;
            if (actor != j.runner) bits |= M.S_NOT_RUNNER;
            if (s == Status.Claimed && t > j.runBy) bits |= M.S_TOO_LATE;
            if (reportHash == bytes32(0)) bits |= M.S_EMPTY_REPORT;
            if (!M.validValue(value)) bits |= M.S_BAD_VALUE;
        } else if (step == Step.Confirm) {
            if (j.confirmBps == 0) bits |= M.S_NO_CONFIRM_NEEDED;
            if (s != Status.Submitted) bits |= M.S_WRONG_STATUS;
            if (actor == j.funder) bits |= M.S_FUNDER_CANNOT;
            if (actor == j.runner) bits |= M.S_RUNNER_CANNOT;
            if (s == Status.Submitted && j.confirmBps > 0 && t > j.confirmBy) bits |= M.S_TOO_LATE;
            if (reportHash == bytes32(0)) bits |= M.S_EMPTY_REPORT;
            if (!M.validValue(value)) bits |= M.S_BAD_VALUE;
        } else if (step == Step.Accept) {
            if (actor != j.funder) bits |= M.S_NOT_FUNDER;
            if (s != Status.Confirmed && s != Status.Contested && !(s == Status.Submitted)) bits |= M.S_WRONG_STATUS;
            if (s == Status.Contested && t > j.reviewBy) bits |= M.S_TOO_LATE;
        } else if (step == Step.Release) {
            if (s == Status.Submitted) {
                uint64 due = j.confirmBps > 0 ? j.confirmBy : j.reviewBy;
                if (t <= due) bits |= M.S_TOO_EARLY;
            } else if (s == Status.Confirmed) {
                if (t <= j.reviewBy) bits |= M.S_TOO_EARLY;
            } else {
                bits |= M.S_WRONG_STATUS;
            }
        } else if (step == Step.Settle) {
            if (s != Status.Contested) bits |= M.S_WRONG_STATUS;
            else if (t <= j.reviewBy) bits |= M.S_TOO_EARLY;
        } else if (step == Step.Cancel) {
            if (s != Status.Open) bits |= M.S_WRONG_STATUS;
            if (actor != j.funder) bits |= M.S_NOT_FUNDER;
        } else if (step == Step.Expire) {
            if (s != Status.Open) bits |= M.S_WRONG_STATUS;
            else if (t <= j.openUntil) bits |= M.S_TOO_EARLY;
        } else if (step == Step.Lapse) {
            if (s != Status.Claimed) bits |= M.S_WRONG_STATUS;
            else if (t <= j.runBy) bits |= M.S_TOO_EARLY;
        } else {
            bits |= M.S_UNKNOWN_STEP;
        }
    }

    function _emitPosted(uint256 jobId) internal {
        Job storage j = _jobs[jobId];
        emit JobPosted(
            jobId,
            j.funder,
            j.token,
            j.bounty,
            j.claimHash,
            j.specHash,
            j.claimValue,
            j.tolerance,
            j.confirmBps,
            j.openUntil,
            j.designatedRunner
        );
    }

    function _dropRunner(uint256 jobId, bool lapsed) internal {
        Job storage j = _jobs[jobId];
        address was = j.runner;
        j.runner = address(0);
        j.runBy = 0;
        if (lapsed) j.lapses += 1;
        bool reopened = block.timestamp <= j.openUntil;
        if (reopened) j.status = Status.Open;
        emit JobUnclaimed(jobId, was, lapsed, reopened);
        if (!reopened) _refund(jobId, 0, OUT_EXPIRED, Status.Refunded);
    }

    function _pay(uint256 jobId, bool confirmed, uint8 outcome) internal {
        Job storage j = _jobs[jobId];
        (uint256 fee, uint256 share, uint256 net) = M.split(j.bounty, j.feeBps, j.confirmBps, confirmed);
        // A job that asked for confirmation and got none: the unused confirm share goes back to the funder.
        uint256 back = (!confirmed && j.confirmBps > 0) ? M.confirmShareOf(j.bounty, j.confirmBps) : 0;
        net -= back;
        _close(j, Status.Paid);
        credit[j.token][j.runner] += net;
        if (share > 0) credit[j.token][j.confirmer] += share;
        if (back > 0) credit[j.token][j.funder] += back;
        if (fee > 0) credit[j.token][FEE_RECIPIENT] += fee;
        j.receipt = M.receiptId(_parties(jobId), M.amounts(j.bounty, net, share, back, fee), j.reportHash, outcome);
        emit JobPaid(jobId, j.runner, j.confirmer, j.token, j.bounty, net, share, back, fee, outcome, j.receipt);
    }

    function _refund(uint256 jobId, uint256 toConfirmer, uint8 outcome, Status status) internal {
        Job storage j = _jobs[jobId];
        uint256 toFunder = uint256(j.bounty) - toConfirmer;
        _close(j, status);
        credit[j.token][j.funder] += toFunder;
        if (toConfirmer > 0) credit[j.token][j.confirmer] += toConfirmer;
        j.receipt = M.receiptId(_parties(jobId), M.amounts(j.bounty, 0, toConfirmer, toFunder, 0), j.reportHash, outcome);
        emit JobRefunded(jobId, j.funder, j.confirmer, j.token, toFunder, toConfirmer, outcome, j.receipt);
    }

    function _parties(uint256 jobId) internal view returns (bytes32) {
        Job storage j = _jobs[jobId];
        return M.parties(jobId, j.funder, j.runner, j.confirmer, j.token);
    }

    /// @dev Moves the job's escrow into credits (the caller assigns them).
    function _close(Job storage j, Status status) internal {
        j.status = status;
        j.closedAt = uint64(block.timestamp);
        escrowed[j.token] -= j.bounty;
        credited[j.token] += j.bounty;
    }

    function _readUint(address token, bytes memory data) internal view returns (bool ok, uint256 value) {
        if (token.code.length == 0) return (false, 0);
        bytes memory ret;
        (ok, ret) = token.staticcall(data);
        if (!ok || ret.length < 32) return (false, 0);
        value = abi.decode(ret, (uint256));
    }

    /// @dev Accepts tokens that return true and tokens that return nothing (USDT style); refuses false and reverts.
    function _safeTransferFrom(address token, address from, address to, uint256 amount) internal {
        (bool ok, bytes memory ret) = token.call(abi.encodeWithSelector(0x23b872dd, from, to, amount));
        if (!ok || (ret.length != 0 && (ret.length < 32 || !abi.decode(ret, (bool))))) revert TransferFailed();
    }

    function _safeTransfer(address token, address to, uint256 amount) internal {
        if (token.code.length == 0) revert TransferFailed();
        (bool ok, bytes memory ret) = token.call(abi.encodeWithSelector(0xa9059cbb, to, amount));
        if (!ok || (ret.length != 0 && (ret.length < 32 || !abi.decode(ret, (bool))))) revert TransferFailed();
    }
}
