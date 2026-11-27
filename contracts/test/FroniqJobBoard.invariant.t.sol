// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {FroniqJobBoard} from "../src/FroniqJobBoard.sol";
import {FroniqTestToken} from "./FroniqMocks.sol";

/// @notice Random funders, runners and strangers post, claim, submit, confirm, accept, release, settle, cancel, expire,
/// lapse and withdraw.
contract FroniqBoardActor is Test {
    FroniqJobBoard public board;
    FroniqTestToken public usd;
    address public treasury = address(0x7EA5);
    address[2] public funders = [address(0xF1), address(0xF2)];
    address[3] public runners = [address(0xB1), address(0xB2), address(0xB3)];
    address public stranger = address(0x5745);
    uint256 public strangerWins;
    uint256 public totalMinted;

    constructor() {
        vm.warp(1_800_000_000);
        board = new FroniqJobBoard(treasury, 300);
        usd = new FroniqTestToken("U", "U", 6);
        for (uint256 i = 0; i < 2; i++) {
            usd.mint(funders[i], 1e15);
            totalMinted += 1e15;
            vm.prank(funders[i]);
            usd.approve(address(board), type(uint256).max);
        }
    }

    function post(uint256 who, uint128 bounty, uint16 confirmBps, uint32 runWindow) external {
        FroniqJobBoard.JobInit memory i;
        i.token = address(usd);
        i.bounty = uint128(bound(bounty, 1, 1e10));
        i.claimHash = keccak256(abi.encode("claim", who));
        i.specHash = keccak256(abi.encode("spec", bounty));
        i.claimValue = 98_000_000;
        i.tolerance = 500_000;
        i.agreeWithin = 10_000;
        i.openWindow = 3 days;
        i.runWindow = uint32(bound(runWindow, 10 minutes, 2 days));
        i.confirmBps = uint16(bound(confirmBps, 0, 3_000));
        i.confirmWindow = 1 days;
        i.reviewWindow = 1 days;
        vm.prank(funders[who % 2]);
        board.postJob(i);
    }

    function step(uint256 who, uint256 id, uint8 s, int64 value) external {
        uint256 n = board.jobCount();
        if (n == 0) return;
        id = 1 + (id % n);
        s = uint8(bound(s, 1, 10));
        value = int64(bound(value, 96_000_000, 100_000_000));
        FroniqJobBoard.Job memory j = board.getJob(id);
        uint256 w = who % 5;
        address actor = w == 0 ? j.funder : w < 4 ? runners[w - 1] : stranger;
        bytes memory call;
        if (s == 1) call = abi.encodeCall(board.claim, (id));
        else if (s == 2) call = abi.encodeCall(board.unclaim, (id));
        else if (s == 3) call = abi.encodeCall(board.submit, (id, keccak256(abi.encode(id, value)), value, value % 7 != 0));
        else if (s == 4) call = abi.encodeCall(board.confirm, (id, keccak256(abi.encode("c", id)), value, true));
        else if (s == 5) call = abi.encodeCall(board.accept, (id));
        else if (s == 6) call = abi.encodeCall(board.release, (id));
        else if (s == 7) call = abi.encodeCall(board.settle, (id));
        else if (s == 8) call = abi.encodeCall(board.cancel, (id));
        else if (s == 9) call = abi.encodeCall(board.expire, (id));
        else call = abi.encodeCall(board.lapse, (id));
        vm.prank(actor);
        (bool ok,) = address(board).call(call);
        // A stranger who is not a party may only claim, confirm, or move the clock.
        if (ok && w == 4 && actor != j.runner && actor != j.funder && (s == 2 || s == 3 || s == 5 || s == 8)) strangerWins++;
    }

    function warp(uint32 s) external {
        vm.warp(block.timestamp + bound(s, 1, 3 days));
    }

    function withdraw(uint256 who) external {
        address a = _all(who % 7);
        if (board.credit(address(usd), a) == 0) return;
        vm.prank(a);
        board.withdraw(address(usd), a);
    }

    function _all(uint256 k) internal view returns (address) {
        if (k < 2) return funders[k];
        if (k < 5) return runners[k - 2];
        if (k == 5) return stranger;
        return treasury;
    }

    function sumCredits() external view returns (uint256 s) {
        for (uint256 k = 0; k < 7; k++) s += board.credit(address(usd), _all(k));
    }

    function sumHeld() external view returns (uint256 s) {
        for (uint256 k = 0; k < 7; k++) s += usd.balanceOf(_all(k));
        s += usd.balanceOf(address(board));
    }

    function escrowFromJobs() external view returns (uint256 s) {
        for (uint256 i = 1; i <= board.jobCount(); i++) {
            FroniqJobBoard.Job memory j = board.getJob(i);
            if (uint8(j.status) >= 1 && uint8(j.status) <= 5) s += j.bounty;
        }
    }
}

contract FroniqJobBoardInvariantTest is Test {
    FroniqBoardActor actor;

    function setUp() public {
        actor = new FroniqBoardActor();
        targetContract(address(actor));
    }

    /// The board holds exactly what is escrowed plus what is credited and not yet withdrawn.
    function invariant_balance_matches_books() public view {
        FroniqJobBoard b = actor.board();
        address t = address(actor.usd());
        assertEq(actor.usd().balanceOf(address(b)), b.escrowed(t) + b.credited(t));
    }

    function invariant_credits_add_up() public view {
        assertEq(actor.sumCredits(), actor.board().credited(address(actor.usd())));
    }

    function invariant_escrow_equals_open_jobs() public view {
        assertEq(actor.escrowFromJobs(), actor.board().escrowed(address(actor.usd())));
    }

    function invariant_no_token_created_or_lost() public view {
        assertEq(actor.sumHeld(), actor.totalMinted());
    }

    function invariant_strangers_never_act_for_a_party() public view {
        assertEq(actor.strangerWins(), 0);
    }
}
