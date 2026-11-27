// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {FroniqJobBoard} from "../src/FroniqJobBoard.sol";

interface IFroniqForkERC20 {
    function balanceOf(address) external view returns (uint256);
    function approve(address, uint256) external returns (bool);
    function decimals() external view returns (uint8);
    function symbol() external view returns (string memory);
}

interface IFroniqWeth {
    function deposit() external payable;
    function approve(address, uint256) external returns (bool);
}

interface IFroniqRouter02 {
    struct ExactInputSingleParams {
        address tokenIn;
        address tokenOut;
        uint24 fee;
        address recipient;
        uint256 amountIn;
        uint256 amountOutMinimum;
        uint160 sqrtPriceLimitX96;
    }

    function exactInputSingle(ExactInputSingleParams calldata p) external payable returns (uint256);
}

/// @notice Runs against a fork of Robinhood Chain (chain 4663) with the real USDG:
/// forge test --match-contract Fork --fork-url <rpc> --evm-version cancun
contract FroniqForkTest is Test {
    address constant USDG = 0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168;
    address constant WETH = 0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73;
    address constant ROUTER = 0xCaf681a66D020601342297493863E78C959E5cb2;
    FroniqJobBoard board;
    address funder = address(0xF00D);
    address runner = address(0xB0B);
    address confirmer = address(0xC0C);
    address treasury = address(0x7EA5);

    function setUp() public {
        if (block.chainid != 4663) return;
        board = new FroniqJobBoard(treasury, 100);
        vm.deal(funder, 2 ether);
        vm.startPrank(funder);
        IFroniqWeth(WETH).deposit{value: 1 ether}();
        IFroniqWeth(WETH).approve(ROUTER, 1 ether);
        uint24[3] memory fees = [uint24(100), 500, 3000];
        for (uint256 i = 0; i < 3; i++) {
            try IFroniqRouter02(ROUTER).exactInputSingle(
                IFroniqRouter02.ExactInputSingleParams(WETH, USDG, fees[i], funder, 0.2 ether, 1, 0)
            ) {
                break;
            } catch {}
        }
        IFroniqForkERC20(USDG).approve(address(board), type(uint256).max);
        vm.stopPrank();
    }

    function _init(uint128 bounty, uint16 confirmBps) internal pure returns (FroniqJobBoard.JobInit memory i) {
        i.token = USDG;
        i.bounty = bounty;
        i.claimHash = keccak256("optdigits k=1");
        i.specHash = keccak256("spec");
        i.claimValue = 98_000_000;
        i.tolerance = 500_000;
        i.agreeWithin = 10_000;
        i.openWindow = 7 days;
        i.runWindow = 1 days;
        i.confirmBps = confirmBps;
        i.confirmWindow = confirmBps > 0 ? 2 days : 0;
        i.reviewWindow = 3 days;
    }

    function test_fork_usdg_is_six_decimals() public view {
        if (block.chainid != 4663) return;
        assertEq(IFroniqForkERC20(USDG).decimals(), 6);
        assertEq(IFroniqForkERC20(USDG).symbol(), "USDG");
        assertGt(IFroniqForkERC20(USDG).balanceOf(funder), 1e6);
    }

    function test_fork_post_claim_submit_confirm_release_with_real_usdg() public {
        if (block.chainid != 4663) return;
        assertEq(board.checkPost(_init(10_000_000, 1_000), funder), 0);
        vm.prank(funder);
        uint256 id = board.postJob(_init(10_000_000, 1_000));
        vm.prank(runner);
        board.claim(id);
        vm.prank(runner);
        board.submit(id, keccak256("report"), 98_000_000, true);
        vm.prank(confirmer);
        board.confirm(id, keccak256("report-b"), 98_000_000, true);
        vm.warp(block.timestamp + 3 days + 1);
        board.release(id);
        vm.prank(runner);
        board.withdraw(USDG, runner);
        vm.prank(confirmer);
        board.withdraw(USDG, confirmer);
        vm.prank(treasury);
        board.withdraw(USDG, treasury);
        assertEq(IFroniqForkERC20(USDG).balanceOf(runner), 8_900_000);
        assertEq(IFroniqForkERC20(USDG).balanceOf(confirmer), 1_000_000);
        assertEq(IFroniqForkERC20(USDG).balanceOf(treasury), 100_000);
        assertEq(IFroniqForkERC20(USDG).balanceOf(address(board)), 0);
    }

    function test_fork_expire_refund_with_real_usdg() public {
        if (block.chainid != 4663) return;
        uint256 before = IFroniqForkERC20(USDG).balanceOf(funder);
        vm.prank(funder);
        uint256 id = board.postJob(_init(1_000_000, 0));
        vm.warp(block.timestamp + 7 days + 1);
        board.expire(id);
        vm.prank(funder);
        board.withdraw(USDG, funder);
        assertEq(IFroniqForkERC20(USDG).balanceOf(funder), before);
    }
}
