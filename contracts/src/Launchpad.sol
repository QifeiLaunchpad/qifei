// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {IUnlockCallback} from "@uniswap/v4-core/src/interfaces/callback/IUnlockCallback.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {FullMath} from "@uniswap/v4-core/src/libraries/FullMath.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {SwapParams, ModifyLiquidityParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {Currency, CurrencyLibrary} from "@uniswap/v4-core/src/types/Currency.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {LontarToken} from "./LontarToken.sol";
import {LontarHook} from "./LontarHook.sol";

/// @notice Creates tokens, opens their Uniswap v4 pool with 100% of supply, and routes trades.
/// There is no function that removes liquidity: positions are locked for good.
contract Launchpad is IUnlockCallback, Ownable {
    using PoolIdLibrary for PoolKey;
    using StateLibrary for IPoolManager;

    int24 public constant TICK_SPACING = 200;
    int24 public constant TICK_LOWER = -887200;
    uint256 public constant MAX_METADATA = 16_384;

    IPoolManager public immutable poolManager;
    LontarHook public immutable hook;

    /// @notice Starting tick for new launches. 175000 is a ~25 OKB opening market cap.
    int24 public startTick = 175_000;

    struct Info {
        address token;
        address creator;
        uint64 createdAt;
        uint16 taxBps;
        uint16 holderShareBps;
        address metadata; // contract whose bytecode holds the JSON metadata
    }

    struct View {
        address token;
        address creator;
        uint64 createdAt;
        uint16 taxBps;
        uint16 holderShareBps;
        string name;
        string symbol;
        uint160 sqrtPriceX96;
        uint256 volume;
        uint256 burned;
        uint256 totalRewards;
        string metadata;
    }

    enum Action {
        Launch,
        Buy,
        Sell,
        Quote
    }

    address[] public allTokens;
    mapping(address => Info) public infoOf;

    event Launched(
        address indexed token, address indexed creator, string name, string symbol, uint16 taxBps, uint16 holderShareBps
    );
    event StartTickChanged(int24 tick);

    error QuoteResult(uint256 amount);
    error Expired();
    error Slippage();
    error UnknownToken();
    error BadInput();
    error OnlyPoolManager();

    constructor(IPoolManager pm, LontarHook hook_, address owner_) Ownable(owner_) {
        poolManager = pm;
        hook = hook_;
    }

    /// @notice Only affects future launches.
    function setStartTick(int24 t) external onlyOwner {
        if (t % TICK_SPACING != 0 || t < 100_000 || t > 220_000) revert BadInput();
        startTick = t;
        emit StartTickChanged(t);
    }

    // --------------------------------------------------------------- launch

    /// @param metadata JSON: image data URI, description, links. Stored on-chain, immutable.
    /// @dev Any OKB sent is spent on the creator's first buy, atomically with the launch.
    function launch(
        string calldata name,
        string calldata symbol,
        string calldata metadata,
        uint16 taxBps,
        uint16 holderShareBps,
        uint256 minTokensOut
    ) external payable returns (address token) {
        if (
            bytes(name).length == 0 || bytes(name).length > 40 || bytes(symbol).length == 0 || bytes(symbol).length > 12
                || bytes(metadata).length > MAX_METADATA || taxBps > 500 || holderShareBps > 10_000
        ) revert BadInput();

        LontarToken t = new LontarToken(name, symbol, msg.sender, address(hook), address(poolManager));
        token = address(t);
        infoOf[token] =
            Info(token, msg.sender, uint64(block.timestamp), taxBps, holderShareBps, _store(bytes(metadata)));
        allTokens.push(token);

        PoolKey memory key = poolKey(token);
        hook.register(key, token, msg.sender, taxBps, holderShareBps);
        emit Launched(token, msg.sender, name, symbol, taxBps, holderShareBps);
        poolManager.initialize(key, TickMath.getSqrtPriceAtTick(startTick));
        poolManager.unlock(abi.encode(Action.Launch, token, msg.sender, uint256(0)));

        // Rounding dust from the position is burned.
        uint256 dust = t.balanceOf(address(this));
        if (dust > 0) t.transfer(t.DEAD(), dust);

        if (msg.value > 0) _buy(token, msg.sender, msg.value, minTokensOut);
    }

    // ---------------------------------------------------------------- trade

    function buy(address token, address to, uint256 minOut, uint256 deadline) external payable returns (uint256) {
        if (block.timestamp > deadline) revert Expired();
        _known(token);
        return _buy(token, to, msg.value, minOut);
    }

    function sell(address token, uint256 amount, uint256 minOut, uint256 deadline) external returns (uint256 out) {
        if (block.timestamp > deadline) revert Expired();
        _known(token);
        out = abi.decode(poolManager.unlock(abi.encode(Action.Sell, token, msg.sender, amount)), (uint256));
        if (out < minOut) revert Slippage();
    }

    function _buy(address token, address to, uint256 amount, uint256 minOut) private returns (uint256 out) {
        if (amount == 0) revert BadInput();
        out = abi.decode(poolManager.unlock(abi.encode(Action.Buy, token, to, amount)), (uint256));
        if (out < minOut) revert Slippage();
    }

    /// @notice Exact simulation including fees. Call off-chain with eth_call.
    function quote(address token, bool isBuy, uint256 amount) external returns (uint256) {
        _known(token);
        try poolManager.unlock(abi.encode(Action.Quote, token, isBuy ? address(1) : address(0), amount)) {
            return 0;
        } catch (bytes memory err) {
            if (err.length == 36 && bytes4(err) == QuoteResult.selector) {
                assembly {
                    mstore(0, mload(add(err, 36)))
                    return(0, 32)
                }
            }
            assembly {
                revert(add(err, 32), mload(err))
            }
        }
    }

    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        if (msg.sender != address(poolManager)) revert OnlyPoolManager();
        (Action action, address token, address who, uint256 amount) =
            abi.decode(data, (Action, address, address, uint256));
        PoolKey memory key = poolKey(token);

        if (action == Action.Launch) {
            uint160 lo = TickMath.getSqrtPriceAtTick(TICK_LOWER);
            uint160 hi = TickMath.getSqrtPriceAtTick(startTick);
            uint256 supply = LontarToken(token).SUPPLY();
            uint256 liquidity = FullMath.mulDiv(supply, 1 << 96, hi - lo);
            (BalanceDelta d,) = poolManager.modifyLiquidity(
                key,
                ModifyLiquidityParams(TICK_LOWER, startTick, int256(liquidity), bytes32(0)),
                ""
            );
            _pay(token, address(this), uint256(uint128(-d.amount1())));
            return "";
        }

        bool isBuy = action == Action.Buy || (action == Action.Quote && who == address(1));
        BalanceDelta delta = poolManager.swap(
            key,
            SwapParams(
                isBuy, -int256(amount), isBuy ? TickMath.MIN_SQRT_PRICE + 1 : TickMath.MAX_SQRT_PRICE - 1
            ),
            abi.encode(who)
        );
        uint256 out = uint256(uint128(isBuy ? delta.amount1() : delta.amount0()));
        if (action == Action.Quote) revert QuoteResult(out);

        if (isBuy) {
            poolManager.settle{value: amount}();
            poolManager.take(key.currency1, who, out);
        } else {
            // Only what the pool actually consumed is pulled from the seller.
            _pay(token, who, uint256(uint128(-delta.amount1())));
            poolManager.take(key.currency0, who, out);
        }
        return abi.encode(out);
    }

    function _pay(address token, address from, uint256 amount) private {
        poolManager.sync(Currency.wrap(token));
        if (from == address(this)) LontarToken(token).transfer(address(poolManager), amount);
        else LontarToken(token).transferFrom(from, address(poolManager), amount);
        poolManager.settle();
    }

    // ---------------------------------------------------------------- views

    function poolKey(address token) public view returns (PoolKey memory) {
        return PoolKey(CurrencyLibrary.ADDRESS_ZERO, Currency.wrap(token), 0, TICK_SPACING, IHooks(address(hook)));
    }

    function tokenCount() external view returns (uint256) {
        return allTokens.length;
    }

    function getToken(address token) public view returns (View memory v) {
        _known(token);
        Info memory i = infoOf[token];
        LontarToken t = LontarToken(token);
        (uint160 p,,,) = poolManager.getSlot0(poolKey(token).toId());
        v = View(
            token,
            i.creator,
            i.createdAt,
            i.taxBps,
            i.holderShareBps,
            t.name(),
            t.symbol(),
            p,
            hook.volume(token),
            t.balanceOf(t.DEAD()),
            t.totalRewards(),
            _load(i.metadata)
        );
    }

    /// @notice Newest first.
    function getTokens(uint256 offset, uint256 limit) external view returns (View[] memory out) {
        uint256 n = allTokens.length;
        if (offset >= n) return out;
        if (limit > n - offset) limit = n - offset;
        out = new View[](limit);
        for (uint256 k; k < limit; ++k) {
            out[k] = getToken(allTokens[n - 1 - offset - k]);
        }
    }

    function _known(address token) private view {
        if (infoOf[token].token == address(0)) revert UnknownToken();
    }

    // Metadata as contract code: much cheaper than storage. Leading 0x00 makes it uncallable.
    function _store(bytes memory data) private returns (address ptr) {
        bytes memory init =
            abi.encodePacked(hex"61", uint16(data.length + 1), hex"80600a3d393df300", data);
        assembly {
            ptr := create(0, add(init, 32), mload(init))
        }
        if (ptr == address(0)) revert BadInput();
    }

    function _load(address ptr) private view returns (string memory) {
        bytes memory code = ptr.code;
        bytes memory data = new bytes(code.length - 1);
        assembly {
            extcodecopy(ptr, add(data, 32), 1, mload(data))
        }
        return string(data);
    }
}
