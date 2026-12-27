// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {IUnlockCallback} from "@uniswap/v4-core/src/interfaces/callback/IUnlockCallback.sol";
import {Hooks} from "@uniswap/v4-core/src/libraries/Hooks.sol";
import {SwapParams, ModifyLiquidityParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {BeforeSwapDelta, toBeforeSwapDelta} from "@uniswap/v4-core/src/types/BeforeSwapDelta.sol";
import {Currency, CurrencyLibrary} from "@uniswap/v4-core/src/types/Currency.sol";
import {LontarToken} from "./LontarToken.sol";

/// @notice Takes the trading fee in OKB on every swap and keeps the books for who is owed what.
/// Fees are held as PoolManager ERC-6909 claims, always fully backed, and paid out on demand.
contract LontarHook is IUnlockCallback {
    using PoolIdLibrary for PoolKey;

    uint256 public constant BASE_FEE_BPS = 100;
    uint256 public constant MAX_TAX_BPS = 500;
    uint256 private constant BPS = 10_000;

    struct PoolInfo {
        address token;
        address creator;
        uint16 taxBps;
        uint16 holderShareBps; // share of the tax that goes to holders, rest to creator
    }

    IPoolManager public immutable poolManager;
    address public immutable deployer;
    address public launchpad;
    address public flywheel;

    mapping(PoolId => PoolInfo) public pools;
    mapping(address => bool) public isToken;
    mapping(address => uint256) public volume; // lifetime OKB volume by token
    mapping(address => uint256) public creatorOwed;
    uint256 public protocolOwed;

    event Trade(
        address indexed token, address indexed trader, bool isBuy, uint256 okb, uint256 tokens, uint256 fee, uint160 sqrtPriceX96
    );
    event CreatorClaimed(address indexed creator, uint256 amount);
    event ProtocolSwept(uint256 amount);

    error OnlyPoolManager();
    error OnlyLaunchpad();
    error OnlyDeployer();
    error OnlyToken();
    error AlreadySet();
    error PartialFill();
    error UnknownToken();
    error NotImplemented();

    modifier onlyPoolManager() {
        if (msg.sender != address(poolManager)) revert OnlyPoolManager();
        _;
    }

    constructor(IPoolManager pm, address deployer_) {
        poolManager = pm;
        deployer = deployer_;
        Hooks.validateHookPermissions(IHooks(address(this)), permissions());
    }

    function permissions() public pure returns (Hooks.Permissions memory p) {
        p.beforeInitialize = true;
        p.beforeAddLiquidity = true;
        p.beforeSwap = true;
        p.afterSwap = true;
        p.beforeSwapReturnDelta = true;
        p.afterSwapReturnDelta = true;
    }

    /// @notice One-time wiring. After this call nothing in the hook can be changed by anyone.
    function wire(address launchpad_, address flywheel_) external {
        if (msg.sender != deployer) revert OnlyDeployer();
        if (launchpad != address(0)) revert AlreadySet();
        require(launchpad_ != address(0) && flywheel_ != address(0));
        launchpad = launchpad_;
        flywheel = flywheel_;
    }

    function register(PoolKey calldata key, address token, address creator, uint16 taxBps, uint16 holderShareBps)
        external
    {
        if (msg.sender != launchpad) revert OnlyLaunchpad();
        require(taxBps <= MAX_TAX_BPS && holderShareBps <= BPS);
        pools[key.toId()] = PoolInfo(token, creator, taxBps, holderShareBps);
        isToken[token] = true;
    }

    // ---------------------------------------------------------------- hooks

    function beforeInitialize(address sender, PoolKey calldata, uint160) external view onlyPoolManager returns (bytes4) {
        if (sender != launchpad) revert OnlyLaunchpad();
        return IHooks.beforeInitialize.selector;
    }

    /// @dev The launchpad position is the only liquidity, and the launchpad cannot remove it.
    function beforeAddLiquidity(
        address sender,
        PoolKey calldata,
        ModifyLiquidityParams calldata,
        bytes calldata
    ) external view onlyPoolManager returns (bytes4) {
        if (sender != launchpad) revert OnlyLaunchpad();
        return IHooks.beforeAddLiquidity.selector;
    }

    /// @dev OKB is currency0. When the trader fixes the OKB side, the fee is taken here.
    function beforeSwap(address, PoolKey calldata key, SwapParams calldata p, bytes calldata)
        external
        onlyPoolManager
        returns (bytes4, BeforeSwapDelta, uint24)
    {
        if (!_okbSpecified(p)) return (IHooks.beforeSwap.selector, toBeforeSwapDelta(0, 0), 0);
        uint256 fee = _specifiedFee(p, pools[key.toId()].taxBps);
        _collect(key.toId(), fee);
        return (IHooks.beforeSwap.selector, toBeforeSwapDelta(int128(int256(fee)), 0), 0);
    }

    function afterSwap(
        address,
        PoolKey calldata key,
        SwapParams calldata p,
        BalanceDelta delta,
        bytes calldata hookData
    ) external onlyPoolManager returns (bytes4, int128) {
        PoolId id = key.toId();
        PoolInfo memory info = pools[id];
        uint256 poolOkb = _abs(delta.amount0());
        uint256 fee;
        int128 hookDelta;
        if (_okbSpecified(p)) {
            fee = _specifiedFee(p, info.taxBps);
            // The fee was charged on the full amount, so the full amount has to trade.
            uint256 expected = p.zeroForOne ? _abs(p.amountSpecified) - fee : _abs(p.amountSpecified) + fee;
            if (poolOkb != expected) revert PartialFill();
        } else {
            uint256 bps = BASE_FEE_BPS + info.taxBps;
            fee = p.zeroForOne ? (poolOkb * bps) / (BPS - bps) : (poolOkb * bps) / BPS;
            _collect(id, fee);
            hookDelta = int128(int256(fee));
        }
        uint256 gross = p.zeroForOne ? poolOkb + fee : poolOkb;
        volume[info.token] += gross;
        // forge-lint: disable-next-line
        address trader = hookData.length == 32 ? abi.decode(hookData, (address)) : tx.origin;
        emit Trade(info.token, trader, p.zeroForOne, gross, _abs(delta.amount1()), fee, _sqrtPrice(id));
        return (IHooks.afterSwap.selector, hookDelta);
    }

    function _okbSpecified(SwapParams calldata p) private pure returns (bool) {
        return p.zeroForOne == (p.amountSpecified < 0);
    }

    function _specifiedFee(SwapParams calldata p, uint256 taxBps) private pure returns (uint256) {
        uint256 bps = BASE_FEE_BPS + taxBps;
        uint256 amt = _abs(p.amountSpecified);
        return p.amountSpecified < 0 ? (amt * bps) / BPS : (amt * bps) / (BPS - bps);
    }

    function _collect(PoolId id, uint256 fee) private {
        if (fee == 0) return;
        PoolInfo memory info = pools[id];
        poolManager.mint(address(this), 0, fee);
        uint256 tax = (fee * info.taxBps) / (BASE_FEE_BPS + info.taxBps);
        uint256 toHolders = (tax * info.holderShareBps) / BPS;
        protocolOwed += fee - tax;
        creatorOwed[info.creator] += tax - toHolders;
        if (toHolders > 0) LontarToken(info.token).notifyReward(toHolders);
    }

    // -------------------------------------------------------------- payouts

    function payReward(address to, uint256 amount) external {
        if (!isToken[msg.sender]) revert OnlyToken();
        _payout(to, amount);
    }

    function claimCreator() external returns (uint256 amount) {
        amount = creatorOwed[msg.sender];
        if (amount == 0) return 0;
        creatorOwed[msg.sender] = 0;
        emit CreatorClaimed(msg.sender, amount);
        _payout(msg.sender, amount);
    }

    /// @notice Anyone can push accrued protocol fees to the flywheel.
    function sweepProtocol() external returns (uint256 amount) {
        amount = protocolOwed;
        if (amount == 0) return 0;
        protocolOwed = 0;
        emit ProtocolSwept(amount);
        _payout(flywheel, amount);
    }

    /// @notice Add OKB to a token's holder rewards.
    function donate(address token) external payable {
        if (!isToken[token]) revert UnknownToken();
        poolManager.unlock(abi.encode(address(0), msg.value));
        LontarToken(token).notifyReward(msg.value);
    }

    function _payout(address to, uint256 amount) private {
        poolManager.unlock(abi.encode(to, amount));
    }

    function unlockCallback(bytes calldata data) external onlyPoolManager returns (bytes memory) {
        (address to, uint256 amount) = abi.decode(data, (address, uint256));
        if (to == address(0)) {
            poolManager.settle{value: amount}();
            poolManager.mint(address(this), 0, amount);
        } else {
            poolManager.burn(address(this), 0, amount);
            poolManager.take(CurrencyLibrary.ADDRESS_ZERO, to, amount);
        }
        return "";
    }

    function _sqrtPrice(PoolId id) private view returns (uint160 p) {
        // Slot0 of the pool: `_pools` lives at storage slot 6 of the PoolManager.
        p = uint160(uint256(poolManager.extsload(keccak256(abi.encodePacked(PoolId.unwrap(id), bytes32(uint256(6)))))));
    }

    function _abs(int256 x) private pure returns (uint256) {
        return uint256(x < 0 ? -x : x);
    }
}
