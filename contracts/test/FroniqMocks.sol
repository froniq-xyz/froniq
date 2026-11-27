// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FroniqJobBoard} from "../src/FroniqJobBoard.sol";

/// @notice Plain ERC-20 for tests (also deployed on anvil by the E2E as a stand-in token when needed).
contract FroniqTestToken {
    string public name;
    string public symbol;
    uint8 public immutable decimals;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    constructor(string memory n, string memory s, uint8 d) {
        name = n;
        symbol = s;
        decimals = d;
    }

    function mint(address to, uint256 v) external {
        balanceOf[to] += v;
        totalSupply += v;
    }

    function approve(address s, uint256 v) public virtual returns (bool) {
        allowance[msg.sender][s] = v;
        return true;
    }

    function transfer(address to, uint256 v) public virtual returns (bool) {
        _move(msg.sender, to, v);
        return true;
    }

    function transferFrom(address f, address to, uint256 v) public virtual returns (bool) {
        uint256 a = allowance[f][msg.sender];
        require(a >= v, "allowance");
        if (a != type(uint256).max) allowance[f][msg.sender] = a - v;
        _move(f, to, v);
        return true;
    }

    function _move(address f, address to, uint256 v) internal virtual {
        require(balanceOf[f] >= v, "balance");
        balanceOf[f] -= v;
        balanceOf[to] += v;
    }
}

/// @notice USDT-style: no return values.
contract FroniqNoReturnToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 v) external {
        balanceOf[to] += v;
    }

    function approve(address s, uint256 v) external {
        allowance[msg.sender][s] = v;
    }

    function transfer(address to, uint256 v) external {
        require(balanceOf[msg.sender] >= v, "balance");
        balanceOf[msg.sender] -= v;
        balanceOf[to] += v;
    }

    function transferFrom(address f, address to, uint256 v) external {
        require(allowance[f][msg.sender] >= v && balanceOf[f] >= v, "nope");
        allowance[f][msg.sender] -= v;
        balanceOf[f] -= v;
        balanceOf[to] += v;
    }
}

/// @notice Returns false instead of reverting.
contract FroniqFalseToken is FroniqTestToken("False", "FALSE", 6) {
    function transferFrom(address, address, uint256) public pure override returns (bool) {
        return false;
    }

    function transfer(address, uint256) public pure override returns (bool) {
        return false;
    }
}

/// @notice Takes 1 % on every move.
contract FroniqFeeToken is FroniqTestToken("Fee", "FEE", 6) {
    function _move(address f, address to, uint256 v) internal override {
        require(balanceOf[f] >= v, "balance");
        uint256 fee = v / 100;
        balanceOf[f] -= v;
        balanceOf[to] += v - fee;
        balanceOf[address(0xdead)] += fee;
    }
}

/// @notice Blocks transfers to one address (USDC-style blocklist).
contract FroniqBlockToken is FroniqTestToken("Block", "BLK", 6) {
    mapping(address => bool) public blocked;

    function setBlocked(address a, bool b) external {
        blocked[a] = b;
    }

    function _move(address f, address to, uint256 v) internal override {
        require(!blocked[to] && !blocked[f], "blocked");
        super._move(f, to, v);
    }
}

/// @notice Calls back into the board during transfer / transferFrom (post again, withdraw again).
contract FroniqReentrantToken is FroniqTestToken("Re", "RE", 6) {
    FroniqJobBoard public board;
    uint8 public mode; // 1 postJob again, 2 withdraw again
    bool public attacked;
    bytes public lastError;
    FroniqJobBoard.JobInit internal _init;

    function arm(FroniqJobBoard b, FroniqJobBoard.JobInit memory init, uint8 m) external {
        board = b;
        _init = init;
        mode = m;
        attacked = false;
    }

    function _attack() internal {
        if (address(board) == address(0) || attacked) return;
        attacked = true;
        if (mode == 1) {
            try board.postJob(_init) {}
            catch (bytes memory e) {
                lastError = e;
            }
        } else if (mode == 2) {
            try board.withdraw(address(this), address(this)) {}
            catch (bytes memory e) {
                lastError = e;
            }
        }
    }

    function transferFrom(address f, address t, uint256 v) public override returns (bool) {
        _attack();
        return super.transferFrom(f, t, v);
    }

    function transfer(address t, uint256 v) public override returns (bool) {
        _attack();
        return super.transfer(t, v);
    }
}
