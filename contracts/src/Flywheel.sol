// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Launchpad} from "./Launchpad.sol";
import {LontarHook} from "./LontarHook.sol";

/// @notice Receives the 1% base fee: 50% buys back and burns the main token,
/// 30% goes to main-token holders, 20% to the treasury. The split is fixed.
contract Flywheel is Ownable {
    address public constant DEAD = 0x000000000000000000000000000000000000dEaD;

    Launchpad public immutable launchpad;
    LontarHook public immutable hook;
    address public mainToken;
    address public treasury;
    address public keeper;

    uint256 public cycles;
    uint256 public totalBuyback;
    uint256 public totalBurned;
    uint256 public totalToHolders;
    uint256 public totalToTreasury;

    event Cycle(uint256 indexed id, uint256 buyback, uint256 burned, uint256 toHolders, uint256 toTreasury);
    event MainTokenSet(address token);
    event TreasurySet(address treasury);
    event KeeperSet(address keeper);

    error NotKeeper();
    error AlreadySet();
    error NothingToDo();
    error TransferFailed();

    constructor(Launchpad l, LontarHook h, address owner_, address treasury_) Ownable(owner_) {
        require(treasury_ != address(0));
        launchpad = l;
        hook = h;
        treasury = treasury_;
        keeper = owner_;
    }

    receive() external payable {}

    /// @notice One time only, so the buyback can never be pointed at another token.
    function setMainToken(address t) external onlyOwner {
        if (mainToken != address(0)) revert AlreadySet();
        require(hook.isToken(t));
        mainToken = t;
        emit MainTokenSet(t);
    }

    function setTreasury(address t) external onlyOwner {
        require(t != address(0));
        treasury = t;
        emit TreasurySet(t);
    }

    function setKeeper(address k) external onlyOwner {
        keeper = k;
        emit KeeperSet(k);
    }

    function pending() public view returns (uint256) {
        return address(this).balance + hook.protocolOwed();
    }

    /// @dev Restricted because minBurn protects the buyback from being sandwiched.
    function execute(uint256 minBurn) external {
        if (msg.sender != keeper && msg.sender != owner()) revert NotKeeper();
        hook.sweepProtocol();
        uint256 pot = address(this).balance;
        if (pot == 0 || mainToken == address(0)) revert NothingToDo();
        uint256 buyback = pot / 2;
        uint256 toHolders = (pot * 30) / 100;
        uint256 toTreasury = pot - buyback - toHolders;

        uint256 burned = launchpad.buy{value: buyback}(mainToken, DEAD, minBurn, block.timestamp);
        hook.donate{value: toHolders}(mainToken);
        (bool ok,) = treasury.call{value: toTreasury}("");
        if (!ok) revert TransferFailed();

        ++cycles;
        totalBuyback += buyback;
        totalBurned += burned;
        totalToHolders += toHolders;
        totalToTreasury += toTreasury;
        emit Cycle(cycles, buyback, burned, toHolders, toTreasury);
    }
}
