// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {FroniqJobBoard} from "../src/FroniqJobBoard.sol";
import {FroniqBountyMath as M} from "../src/FroniqBountyMath.sol";
import {
    FroniqTestToken,
    FroniqNoReturnToken,
    FroniqFalseToken,
    FroniqFeeToken,
    FroniqBlockToken,
    FroniqReentrantToken
} from "./FroniqMocks.sol";

contract FroniqJobBoardTest is Test {
    FroniqJobBoard board;
    FroniqTestToken usd;
    address treasury = address(0x7EA5);
    address funder = address(0xF0);
    address runner = address(0xB1);
    address confirmer = address(0xB2);
    address stranger = address(0x5745);

    // 98.00 % claimed, tolerance 0.50 percentage points (values scaled by 1e6).
    int64 constant CLAIM = 98_000_000;
    uint64 constant TOL = 500_000;
    uint128 constant BOUNTY = 100_000_000; // 100 USDG (6 decimals)

    function setUp() public {
        vm.warp(1_800_000_000);
        board = new FroniqJobBoard(treasury, 200); // 2 %
        usd = new FroniqTestToken("Global Dollar", "USDG", 6);
        usd.mint(funder, 1e12);
        vm.prank(funder);
        usd.approve(address(board), type(uint256).max);
    }

    function _init(uint16 confirmBps) internal view returns (FroniqJobBoard.JobInit memory i) {
        i.token = address(usd);
        i.bounty = BOUNTY;
        i.claimHash = keccak256("optdigits k=1 test accuracy 98.00");
        i.specHash = keccak256("spec");
        i.claimValue = CLAIM;
        i.tolerance = TOL;
        i.agreeWithin = 10_000;
        i.openWindow = 7 days;
        i.runWindow = 1 days;
        i.confirmBps = confirmBps;
        i.confirmWindow = confirmBps > 0 ? 2 days : 0;
        i.reviewWindow = 3 days;
    }

    function _post(uint16 confirmBps) internal returns (uint256 id) {
        vm.prank(funder);
        id = board.postJob(_init(confirmBps));
    }

    function _claimSubmit(uint256 id, int64 value, bool ran) internal {
        vm.prank(runner);
        board.claim(id);
        vm.prank(runner);
        board.submit(id, keccak256("report"), value, ran);
    }

    function _wd(address a) internal returns (uint256 got) {
        uint256 c = board.credit(address(usd), a);
        if (c == 0) return 0;
        uint256 b = usd.balanceOf(a);
        vm.prank(a);
        board.withdraw(address(usd), a);
        got = usd.balanceOf(a) - b;
    }

    // ------------------------------------------------------------------ deployment

    function test_constructor_caps_fee() public {
        vm.expectRevert(FroniqJobBoard.BadFee.selector);
        new FroniqJobBoard(treasury, 301);
        vm.expectRevert(FroniqJobBoard.BadFee.selector);
        new FroniqJobBoard(address(0), 1);
        FroniqJobBoard b = new FroniqJobBoard(address(0), 0);
        assertEq(b.FEE_BPS(), 0);
    }

    // ------------------------------------------------------------------ post

    function test_post_escrows_exact_bounty() public {
        uint256 b = usd.balanceOf(funder);
        uint256 id = _post(0);
        assertEq(id, 1);
        assertEq(usd.balanceOf(address(board)), BOUNTY);
        assertEq(usd.balanceOf(funder), b - BOUNTY);
        assertEq(board.escrowed(address(usd)), BOUNTY);
        FroniqJobBoard.Job memory j = board.getJob(id);
        assertEq(uint8(j.status), uint8(FroniqJobBoard.Status.Open));
        assertEq(j.openUntil, block.timestamp + 7 days);
        assertEq(j.feeBps, 200);
    }

    function test_checkPost_reports_every_bad_field() public view {
        FroniqJobBoard.JobInit memory i;
        i.token = address(0x1234);
        i.confirmBps = 5_000;
        i.claimValue = type(int64).max;
        i.tolerance = type(uint64).max;
        uint256 bits = board.checkPost(i, address(0));
        assertTrue(bits & M.P_BAD_BOUNTY != 0);
        assertTrue(bits & M.P_TOKEN_NO_CODE != 0);
        assertTrue(bits & M.P_EMPTY_CLAIM != 0);
        assertTrue(bits & M.P_EMPTY_SPEC != 0);
        assertTrue(bits & M.P_BAD_VALUE != 0);
        assertTrue(bits & M.P_BAD_TOLERANCE != 0);
        assertTrue(bits & M.P_BAD_OPEN_WINDOW != 0);
        assertTrue(bits & M.P_BAD_RUN_WINDOW != 0);
        assertTrue(bits & M.P_BAD_CONFIRM != 0);
        assertTrue(bits & M.P_BAD_REVIEW_WINDOW != 0);
        assertTrue(bits & M.P_ZERO_FUNDER != 0);
    }

    function test_checkPost_zero_when_fine_and_allowance_balance_bits() public {
        assertEq(board.checkPost(_init(1_000), funder), 0);
        uint256 bits = board.checkPost(_init(0), stranger);
        assertEq(bits, M.P_ALLOWANCE_LOW | M.P_BALANCE_LOW);
        FroniqJobBoard.JobInit memory i = _init(0);
        i.designatedRunner = funder;
        assertEq(board.checkPost(i, funder), M.P_RUNNER_IS_FUNDER);
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(FroniqJobBoard.PostRefused.selector, M.P_ALLOWANCE_LOW | M.P_BALANCE_LOW));
        board.postJob(_init(0));
    }

    // ------------------------------------------------------------------ happy paths

    function test_no_confirm_accept_pays_runner_minus_fee() public {
        uint256 id = _post(0);
        _claimSubmit(id, 98_000_000, true);
        FroniqJobBoard.Job memory j = board.getJob(id);
        assertEq(j.runnerVerdict, M.V_WITHIN);
        assertEq(j.reviewBy, block.timestamp + 3 days);
        vm.prank(funder);
        board.accept(id);
        assertEq(_wd(runner), 98_000_000);
        assertEq(_wd(treasury), 2_000_000);
        assertEq(usd.balanceOf(address(board)), 0);
        assertTrue(board.getJob(id).receipt != bytes32(0));
    }

    function test_outside_tolerance_still_pays_the_same() public {
        uint256 id = _post(0);
        _claimSubmit(id, 97_380_000, true); // 0.62 pp below the claim
        assertEq(board.getJob(id).runnerVerdict, M.V_OUTSIDE);
        vm.warp(block.timestamp + 3 days + 1);
        vm.prank(stranger);
        board.release(id);
        assertEq(_wd(runner), 98_000_000);
    }

    function test_could_not_run_verdict() public {
        uint256 id = _post(0);
        _claimSubmit(id, 12345, false);
        FroniqJobBoard.Job memory j = board.getJob(id);
        assertEq(j.runnerVerdict, M.V_NOT_RUN);
        assertEq(j.runnerValue, 0);
    }

    function test_release_too_early_refused() public {
        uint256 id = _post(0);
        _claimSubmit(id, CLAIM, true);
        vm.expectRevert(abi.encodeWithSelector(FroniqJobBoard.StepRefused.selector, M.S_TOO_EARLY));
        board.release(id);
    }

    function test_confirm_agree_then_release_splits_three_ways() public {
        uint256 id = _post(1_000); // 10 % confirm share
        _claimSubmit(id, 98_000_000, true);
        assertEq(board.getJob(id).confirmBy, block.timestamp + 2 days);
        vm.prank(confirmer);
        board.confirm(id, keccak256("report-2"), 98_005_000, true);
        assertEq(uint8(board.getJob(id).status), uint8(FroniqJobBoard.Status.Confirmed));
        vm.warp(block.timestamp + 3 days + 1);
        board.release(id);
        assertEq(_wd(runner), 88_000_000);
        assertEq(_wd(confirmer), 10_000_000);
        assertEq(_wd(treasury), 2_000_000);
        assertEq(usd.balanceOf(address(board)), 0);
    }

    function test_confirm_disagree_contested_settle_refunds_funder() public {
        uint256 id = _post(1_000);
        _claimSubmit(id, 98_000_000, true);
        vm.prank(confirmer);
        board.confirm(id, keccak256("report-2"), 97_000_000, true); // outside tolerance -> different verdict
        assertEq(uint8(board.getJob(id).status), uint8(FroniqJobBoard.Status.Contested));
        vm.expectRevert(abi.encodeWithSelector(FroniqJobBoard.StepRefused.selector, M.S_TOO_EARLY));
        board.settle(id);
        vm.warp(block.timestamp + 3 days + 1);
        // the funder may no longer accept
        vm.prank(funder);
        vm.expectRevert(abi.encodeWithSelector(FroniqJobBoard.StepRefused.selector, M.S_TOO_LATE));
        board.accept(id);
        board.settle(id);
        uint256 fb = usd.balanceOf(funder);
        assertEq(_wd(confirmer), 10_000_000);
        _wd(funder);
        assertEq(usd.balanceOf(funder) - fb, 90_000_000);
        assertEq(board.credit(address(usd), runner), 0);
        assertEq(board.credit(address(usd), treasury), 0);
    }

    function test_contested_funder_may_accept_in_window() public {
        uint256 id = _post(1_000);
        _claimSubmit(id, 98_000_000, true);
        vm.prank(confirmer);
        board.confirm(id, keccak256("r2"), 98_200_000, true); // same verdict but further apart than agreeWithin
        assertEq(uint8(board.getJob(id).status), uint8(FroniqJobBoard.Status.Contested));
        vm.prank(funder);
        board.accept(id);
        assertEq(_wd(runner), 88_000_000);
        assertEq(_wd(confirmer), 10_000_000);
    }

    function test_unconfirmed_release_returns_share_to_funder() public {
        uint256 id = _post(1_000);
        _claimSubmit(id, 98_000_000, true);
        vm.warp(block.timestamp + 2 days + 1);
        vm.prank(confirmer);
        vm.expectRevert(abi.encodeWithSelector(FroniqJobBoard.StepRefused.selector, M.S_TOO_LATE));
        board.confirm(id, keccak256("late"), CLAIM, true);
        board.release(id);
        assertEq(_wd(runner), 88_000_000);
        uint256 fb = usd.balanceOf(funder);
        _wd(funder);
        assertEq(usd.balanceOf(funder) - fb, 10_000_000);
        assertEq(_wd(treasury), 2_000_000);
    }

    // ------------------------------------------------------------------ hostile actors

    function test_funder_cannot_claim_or_confirm() public {
        uint256 id = _post(1_000);
        vm.prank(funder);
        vm.expectRevert(abi.encodeWithSelector(FroniqJobBoard.StepRefused.selector, M.S_FUNDER_CANNOT));
        board.claim(id);
        _claimSubmit(id, CLAIM, true);
        vm.prank(funder);
        vm.expectRevert(abi.encodeWithSelector(FroniqJobBoard.StepRefused.selector, M.S_FUNDER_CANNOT));
        board.confirm(id, keccak256("x"), CLAIM, true);
        vm.prank(runner);
        vm.expectRevert(abi.encodeWithSelector(FroniqJobBoard.StepRefused.selector, M.S_RUNNER_CANNOT));
        board.confirm(id, keccak256("x"), CLAIM, true);
    }

    function test_confirm_on_job_without_confirmation_refused() public {
        uint256 id = _post(0);
        _claimSubmit(id, CLAIM, true);
        vm.prank(confirmer);
        vm.expectRevert(abi.encodeWithSelector(FroniqJobBoard.StepRefused.selector, M.S_NO_CONFIRM_NEEDED));
        board.confirm(id, keccak256("x"), CLAIM, true);
    }

    function test_designated_runner_only() public {
        FroniqJobBoard.JobInit memory i = _init(0);
        i.designatedRunner = runner;
        vm.prank(funder);
        uint256 id = board.postJob(i);
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(FroniqJobBoard.StepRefused.selector, M.S_NOT_DESIGNATED));
        board.claim(id);
        vm.prank(runner);
        board.claim(id);
    }

    function test_stranger_cannot_submit_accept_cancel() public {
        uint256 id = _post(0);
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(FroniqJobBoard.StepRefused.selector, M.S_NOT_FUNDER));
        board.cancel(id);
        vm.prank(runner);
        board.claim(id);
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(FroniqJobBoard.StepRefused.selector, M.S_NOT_RUNNER));
        board.submit(id, keccak256("r"), CLAIM, true);
        vm.prank(runner);
        board.submit(id, keccak256("r"), CLAIM, true);
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(FroniqJobBoard.StepRefused.selector, M.S_NOT_FUNDER));
        board.accept(id);
    }

    function test_funder_cannot_cancel_after_claim() public {
        uint256 id = _post(0);
        vm.prank(runner);
        board.claim(id);
        vm.prank(funder);
        vm.expectRevert(abi.encodeWithSelector(FroniqJobBoard.StepRefused.selector, M.S_WRONG_STATUS));
        board.cancel(id);
    }

    function test_submit_rejects_empty_report_and_bad_value() public {
        uint256 id = _post(0);
        vm.prank(runner);
        board.claim(id);
        vm.prank(runner);
        vm.expectRevert(abi.encodeWithSelector(FroniqJobBoard.StepRefused.selector, M.S_EMPTY_REPORT | M.S_BAD_VALUE));
        board.submit(id, bytes32(0), type(int64).min, true);
    }

    function test_double_submit_refused() public {
        uint256 id = _post(0);
        _claimSubmit(id, CLAIM, true);
        vm.prank(runner);
        vm.expectRevert(abi.encodeWithSelector(FroniqJobBoard.StepRefused.selector, M.S_WRONG_STATUS));
        board.submit(id, keccak256("again"), 1, true);
    }

    function test_double_accept_refused() public {
        uint256 id = _post(0);
        _claimSubmit(id, CLAIM, true);
        vm.prank(funder);
        board.accept(id);
        vm.prank(funder);
        vm.expectRevert(abi.encodeWithSelector(FroniqJobBoard.StepRefused.selector, M.S_WRONG_STATUS));
        board.accept(id);
    }

    function test_unknown_job_and_step() public view {
        assertEq(board.checkStep(99, runner, 1, 0, bytes32(0)), M.S_UNKNOWN_JOB);
        assertEq(board.checkStep(1, runner, 0, 0, bytes32(0)), M.S_UNKNOWN_STEP);
        assertEq(board.checkStep(1, runner, 11, 0, bytes32(0)), M.S_UNKNOWN_STEP);
    }

    // ------------------------------------------------------------------ timeouts

    function test_cancel_refunds_in_full() public {
        uint256 id = _post(0);
        vm.prank(funder);
        board.cancel(id);
        assertEq(uint8(board.getJob(id).status), uint8(FroniqJobBoard.Status.Cancelled));
        assertEq(_wd(funder), BOUNTY);
    }

    function test_expire_after_open_window() public {
        uint256 id = _post(0);
        vm.expectRevert(abi.encodeWithSelector(FroniqJobBoard.StepRefused.selector, M.S_TOO_EARLY));
        board.expire(id);
        vm.warp(block.timestamp + 7 days + 1);
        vm.prank(runner);
        vm.expectRevert(abi.encodeWithSelector(FroniqJobBoard.StepRefused.selector, M.S_TOO_LATE));
        board.claim(id);
        board.expire(id);
        assertEq(_wd(funder), BOUNTY);
    }

    function test_lapse_reopens_then_another_runner_claims() public {
        uint256 id = _post(0);
        vm.prank(runner);
        board.claim(id);
        vm.warp(block.timestamp + 1 days + 1);
        vm.prank(runner);
        vm.expectRevert(abi.encodeWithSelector(FroniqJobBoard.StepRefused.selector, M.S_TOO_LATE));
        board.submit(id, keccak256("late"), CLAIM, true);
        board.lapse(id);
        FroniqJobBoard.Job memory j = board.getJob(id);
        assertEq(uint8(j.status), uint8(FroniqJobBoard.Status.Open));
        assertEq(j.lapses, 1);
        assertEq(j.runner, address(0));
        vm.prank(confirmer);
        board.claim(id);
    }

    function test_lapse_after_open_window_refunds() public {
        uint256 id = _post(0);
        vm.warp(block.timestamp + 7 days - 10);
        vm.prank(runner);
        board.claim(id);
        vm.warp(block.timestamp + 1 days + 1);
        board.lapse(id);
        assertEq(uint8(board.getJob(id).status), uint8(FroniqJobBoard.Status.Refunded));
        assertEq(_wd(funder), BOUNTY);
    }

    function test_unclaim_reopens() public {
        uint256 id = _post(0);
        vm.prank(runner);
        board.claim(id);
        vm.prank(runner);
        board.unclaim(id);
        assertEq(uint8(board.getJob(id).status), uint8(FroniqJobBoard.Status.Open));
        assertEq(board.getJob(id).lapses, 0);
    }

    // ------------------------------------------------------------------ hostile tokens

    function _postWith(address token) internal returns (bool ok, bytes memory err) {
        FroniqJobBoard.JobInit memory i = _init(0);
        i.token = token;
        vm.prank(funder);
        (ok, err) = address(board).call(abi.encodeCall(board.postJob, (i)));
    }

    function test_fee_on_transfer_refused() public {
        FroniqFeeToken t = new FroniqFeeToken();
        t.mint(funder, 1e12);
        vm.prank(funder);
        t.approve(address(board), type(uint256).max);
        (bool ok, bytes memory err) = _postWith(address(t));
        assertFalse(ok);
        assertEq(bytes4(err), FroniqJobBoard.FeeOnTransfer.selector);
    }

    function test_false_returning_token_refused() public {
        FroniqFalseToken t = new FroniqFalseToken();
        t.mint(funder, 1e12);
        vm.prank(funder);
        t.approve(address(board), type(uint256).max);
        (bool ok, bytes memory err) = _postWith(address(t));
        assertFalse(ok);
        assertEq(bytes4(err), FroniqJobBoard.TransferFailed.selector);
    }

    function test_no_return_token_works_end_to_end() public {
        FroniqNoReturnToken t = new FroniqNoReturnToken();
        t.mint(funder, 1e12);
        vm.prank(funder);
        t.approve(address(board), type(uint256).max);
        (bool ok,) = _postWith(address(t));
        assertTrue(ok);
        vm.prank(funder);
        board.cancel(1);
        vm.prank(funder);
        board.withdraw(address(t), funder);
        assertEq(t.balanceOf(funder), 1e12);
    }

    function test_blocklisted_runner_does_not_freeze_others() public {
        FroniqBlockToken t = new FroniqBlockToken();
        t.mint(funder, 1e12);
        vm.prank(funder);
        t.approve(address(board), type(uint256).max);
        _postWith(address(t));
        vm.prank(runner);
        board.claim(1);
        vm.prank(runner);
        board.submit(1, keccak256("r"), CLAIM, true);
        vm.prank(funder);
        board.accept(1);
        t.setBlocked(runner, true);
        vm.prank(runner);
        vm.expectRevert(FroniqJobBoard.TransferFailed.selector);
        board.withdraw(address(t), runner);
        // runner can route to another address, and the fee recipient is unaffected
        vm.prank(runner);
        board.withdraw(address(t), address(0xABC));
        vm.prank(treasury);
        board.withdraw(address(t), treasury);
        assertEq(t.balanceOf(address(board)), 0);
    }

    function test_reentrant_post_blocked() public {
        FroniqReentrantToken t = new FroniqReentrantToken();
        t.mint(funder, 1e12);
        vm.prank(funder);
        t.approve(address(board), type(uint256).max);
        FroniqJobBoard.JobInit memory i = _init(0);
        i.token = address(t);
        t.arm(board, i, 1);
        vm.prank(funder);
        board.postJob(i);
        assertTrue(t.attacked());
        assertEq(bytes4(t.lastError()), FroniqJobBoard.Reentrancy.selector);
        assertEq(board.jobCount(), 1);
    }

    function test_reentrant_withdraw_blocked() public {
        FroniqReentrantToken t = new FroniqReentrantToken();
        t.mint(funder, 1e12);
        vm.prank(funder);
        t.approve(address(board), type(uint256).max);
        FroniqJobBoard.JobInit memory i = _init(0);
        i.token = address(t);
        vm.prank(funder);
        board.postJob(i);
        vm.prank(funder);
        board.cancel(1);
        t.arm(board, i, 2);
        vm.prank(funder);
        board.withdraw(address(t), funder);
        assertEq(bytes4(t.lastError()), FroniqJobBoard.Reentrancy.selector);
        assertEq(t.balanceOf(funder), 1e12);
    }

    function test_withdraw_nothing_and_zero_to() public {
        vm.prank(stranger);
        vm.expectRevert(FroniqJobBoard.NothingToWithdraw.selector);
        board.withdraw(address(usd), stranger);
        vm.prank(stranger);
        vm.expectRevert(FroniqJobBoard.ZeroAddress.selector);
        board.withdraw(address(usd), address(0));
    }

    function test_events_on_submit() public {
        uint256 id = _post(0);
        vm.prank(runner);
        board.claim(id);
        vm.expectEmit(true, true, false, true);
        emit FroniqJobBoard.ReportSubmitted(id, runner, keccak256("r"), 97_380_000, M.V_OUTSIDE, uint64(block.timestamp + 3 days));
        vm.prank(runner);
        board.submit(id, keccak256("r"), 97_380_000, true);
    }

    function test_receipt_id_recomputable() public {
        uint256 id = _post(0);
        _claimSubmit(id, CLAIM, true);
        vm.prank(funder);
        board.accept(id);
        bytes32 want = keccak256(
            abi.encode(
                keccak256(abi.encode(id, funder, runner, address(0), address(usd))),
                keccak256(abi.encode(uint256(BOUNTY), uint256(98_000_000), uint256(0), uint256(0), uint256(2_000_000))),
                keccak256("report"),
                uint8(1)
            )
        );
        assertEq(board.getJob(id).receipt, want);
    }

    // ------------------------------------------------------------------ fuzz

    function testFuzz_split_conserves(uint128 bounty, uint16 feeBps, uint16 confirmBps, bool confirmed) public pure {
        bounty = uint128(bound(bounty, 1, M.MAX_BOUNTY));
        feeBps = uint16(bound(feeBps, 0, M.MAX_FEE_BPS));
        confirmBps = uint16(bound(confirmBps, 0, M.MAX_CONFIRM_BPS));
        (uint256 fee, uint256 share, uint256 net) = M.split(bounty, feeBps, confirmBps, confirmed);
        assertEq(fee + share + net, bounty);
        assertLe(fee, uint256(bounty) * 300 / 10_000);
    }

    function testFuzz_verdict_symmetric(int64 claimed, int64 value, uint64 tol) public pure {
        claimed = int64(bound(claimed, -M.MAX_ABS_VALUE, M.MAX_ABS_VALUE));
        value = int64(bound(value, -M.MAX_ABS_VALUE, M.MAX_ABS_VALUE));
        tol = uint64(bound(tol, 0, M.MAX_TOLERANCE));
        assertEq(M.verdictOf(claimed, value, tol, true), M.verdictOf(value, claimed, tol, true));
        if (claimed == value) assertEq(M.verdictOf(claimed, value, tol, true), M.V_WITHIN);
        assertEq(M.verdictOf(claimed, value, tol, false), M.V_NOT_RUN);
    }

    function testFuzz_full_cycle_conserves(uint128 bounty, int64 v1, int64 v2, uint16 confirmBps, uint8 path) public {
        bounty = uint128(bound(bounty, 1, 1e11));
        confirmBps = uint16(bound(confirmBps, 0, 3_000));
        v1 = int64(bound(v1, 90_000_000, 100_000_000));
        v2 = int64(bound(v2, 90_000_000, 100_000_000));
        FroniqJobBoard.JobInit memory i = _init(confirmBps);
        i.bounty = bounty;
        vm.prank(funder);
        uint256 id = board.postJob(i);
        _claimSubmit(id, v1, true);
        if (confirmBps > 0 && path % 2 == 0) {
            vm.prank(confirmer);
            board.confirm(id, keccak256("c"), v2, true);
        }
        vm.warp(block.timestamp + 6 days);
        FroniqJobBoard.Status s = board.getJob(id).status;
        if (s == FroniqJobBoard.Status.Contested) board.settle(id);
        else board.release(id);
        uint256 total = _wd(runner) + _wd(confirmer) + _wd(treasury) + _wd(funder);
        assertEq(total, bounty);
        assertEq(usd.balanceOf(address(board)), 0);
        assertEq(board.escrowed(address(usd)), 0);
    }
}
