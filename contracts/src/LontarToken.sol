// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

interface IRewardPayer {
    function payReward(address to, uint256 amount) external;
}

/// @notice Fixed-supply ERC-20. No owner, no mint, no pause, no transfer tax.
/// Trading fees earmarked for holders are tracked here pro rata; the OKB itself stays in the hook.
contract LontarToken is ERC20 {
    uint256 public constant SUPPLY = 1_000_000_000e18;
    address public constant DEAD = 0x000000000000000000000000000000000000dEaD;
    uint256 private constant Q = 2 ** 128;

    address public immutable hook;
    address public immutable launchpad;
    address public immutable poolManager;
    address public immutable creator;

    uint256 public accPerToken; // Q128
    uint256 public undistributed; // rewards received while nobody was eligible
    uint256 public totalRewards;
    mapping(address => uint256) private _paidAcc;
    mapping(address => uint256) private _owed;

    event RewardsAdded(uint256 amount);
    event RewardsClaimed(address indexed account, uint256 amount);

    error OnlyHook();

    constructor(string memory n, string memory s, address creator_, address hook_, address poolManager_)
        ERC20(n, s)
    {
        hook = hook_;
        launchpad = msg.sender;
        poolManager = poolManager_;
        creator = creator_;
        _mint(msg.sender, SUPPLY);
    }

    /// @dev Pool inventory, launch inventory and burned tokens never earn.
    function isExcluded(address a) public view returns (bool) {
        return a == poolManager || a == launchpad || a == DEAD || a == address(0);
    }

    function eligibleSupply() public view returns (uint256) {
        return totalSupply() - balanceOf(poolManager) - balanceOf(launchpad) - balanceOf(DEAD);
    }

    function notifyReward(uint256 amount) external {
        if (msg.sender != hook) revert OnlyHook();
        totalRewards += amount;
        uint256 eligible = eligibleSupply();
        uint256 pot = undistributed + amount;
        if (eligible == 0) {
            undistributed = pot;
        } else {
            undistributed = 0;
            accPerToken += (pot * Q) / eligible;
        }
        emit RewardsAdded(amount);
    }

    function claimable(address a) public view returns (uint256) {
        if (isExcluded(a)) return 0;
        return _owed[a] + (balanceOf(a) * (accPerToken - _paidAcc[a])) / Q;
    }

    function claim() external returns (uint256 amount) {
        _settle(msg.sender);
        amount = _owed[msg.sender];
        if (amount == 0) return 0;
        _owed[msg.sender] = 0;
        emit RewardsClaimed(msg.sender, amount);
        IRewardPayer(hook).payReward(msg.sender, amount);
    }

    function _settle(address a) private {
        if (isExcluded(a)) return;
        _owed[a] = claimable(a);
        _paidAcc[a] = accPerToken;
    }

    function _update(address from, address to, uint256 value) internal override {
        _settle(from);
        _settle(to);
        super._update(from, to, value);
    }
}
