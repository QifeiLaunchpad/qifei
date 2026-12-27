// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {PoolManager} from "@uniswap/v4-core/src/PoolManager.sol";
import {SwapParams, ModifyLiquidityParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {QifeiHook} from "../src/QifeiHook.sol";
import {QifeiToken} from "../src/QifeiToken.sol";
import {Launchpad} from "../src/Launchpad.sol";
import {Flywheel} from "../src/Flywheel.sol";

/// A third-party router, to prove fees hold for all four swap shapes.
contract RawRouter {
    IPoolManager pm;

    constructor(IPoolManager p) payable {
        pm = p;
    }

    receive() external payable {}

    function swap(PoolKey memory k, bool zf1, int256 amt, uint160 limit) external returns (BalanceDelta) {
        return abi.decode(pm.unlock(abi.encode(k, zf1, amt, limit)), (BalanceDelta));
    }

    function addLiq(PoolKey memory k) external {
        pm.unlock(abi.encode(k, false, int256(0), uint160(0)));
    }

    function unlockCallback(bytes calldata d) external returns (bytes memory) {
        (PoolKey memory k, bool z, int256 amt, uint160 lim) = abi.decode(d, (PoolKey, bool, int256, uint160));
        if (amt == 0) {
            pm.modifyLiquidity(k, ModifyLiquidityParams(-200, 200, 1e18, 0), "");
            return "";
        }
        BalanceDelta b = pm.swap(k, SwapParams(z, amt, lim), "");
        if (b.amount0() < 0) pm.settle{value: uint128(-b.amount0())}();
        if (b.amount0() > 0) pm.take(k.currency0, address(this), uint128(b.amount0()));
        if (b.amount1() < 0) {
            pm.sync(k.currency1);
            QifeiToken(Currency.unwrap(k.currency1)).transfer(address(pm), uint128(-b.amount1()));
            pm.settle();
        }
        if (b.amount1() > 0) pm.take(k.currency1, address(this), uint128(b.amount1()));
        return abi.encode(b);
    }
}

contract QifeiTest is Test {
    PoolManager pm;
    QifeiHook hook;
    Launchpad pad;
    Flywheel fly;
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address creator = makeAddr("creator");
    address treasury = makeAddr("treasury");

    function setUp() public virtual {
        pm = _poolManager();
        address h = address(uint160(0x4444 << 144) | uint160(0x28CC));
        deployCodeTo("QifeiHook.sol:QifeiHook", abi.encode(pm, address(this)), h);
        hook = QifeiHook(h);
        pad = new Launchpad(pm, hook, address(this));
        fly = new Flywheel(pad, hook, address(this), treasury);
        hook.wire(address(pad), address(fly));
        vm.deal(alice, 1000 ether);
        vm.deal(bob, 1000 ether);
        vm.deal(creator, 1000 ether);
    }

    function _poolManager() internal virtual returns (PoolManager) {
        return new PoolManager(address(this));
    }

    function _launch(uint16 tax, uint16 share, uint256 value) internal returns (QifeiToken t) {
        vm.prank(creator);
        t = QifeiToken(pad.launch{value: value}("Test", "TST", '{"d":"hi"}', tax, share, 0));
    }

    function _buy(address who, QifeiToken t, uint256 v) internal returns (uint256) {
        vm.prank(who);
        return pad.buy{value: v}(address(t), who, 0, block.timestamp);
    }

    function _sellAll(address who, QifeiToken t) internal returns (uint256 out) {
        uint256 b = t.balanceOf(who);
        vm.startPrank(who);
        t.approve(address(pad), b);
        out = pad.sell(address(t), b, 0, block.timestamp);
        vm.stopPrank();
    }

    /// Every OKB the hook owes is backed by claims it holds.
    function _solvent(QifeiToken t, address[3] memory who) internal view {
        uint256 owed = hook.protocolOwed() + hook.creatorOwed(creator) + t.undistributed();
        for (uint256 i; i < 3; ++i) owed += t.claimable(who[i]);
        uint256 held = pm.balanceOf(address(hook), 0);
        assertGe(held, owed, "insolvent");
        assertApproxEqAbs(held, owed, 1e6, "stranded OKB");
    }

    function test_launchOpensAtExpectedMarketCap() public {
        QifeiToken t = _launch(0, 0, 0);
        assertEq(t.balanceOf(address(pad)), 0);
        assertLt(t.balanceOf(t.DEAD()), 1e18);
        uint256 out = _buy(alice, t, 0.01 ether);
        uint256 mcap = 0.0099 ether * 1e27 / out;
        assertApproxEqRel(mcap, 25 ether, 0.02e18);
        Launchpad.View[] memory v = pad.getTokens(0, 10);
        assertEq(v.length, 1);
        assertEq(v[0].metadata, '{"d":"hi"}');
        assertEq(v[0].volume, 0.01 ether);
    }

    function test_maxMetadata() public {
        string memory m = string(new bytes(16_384));
        vm.prank(creator);
        address t = pad.launch("A", "A", m, 0, 0, 0);
        assertEq(bytes(pad.getToken(t).metadata).length, 16_384);
    }

    function test_feeSplit() public {
        QifeiToken t = _launch(500, 6000, 0);
        _buy(alice, t, 10 ether);
        assertEq(hook.protocolOwed(), 0.1 ether);
        assertEq(hook.creatorOwed(creator), 0.2 ether);
        assertEq(t.undistributed(), 0.3 ether); // nobody held yet
        _buy(bob, t, 10 ether);
        assertApproxEqAbs(t.claimable(alice), 0.6 ether, 10);
        uint256 b = alice.balance;
        vm.prank(alice);
        t.claim();
        assertApproxEqAbs(alice.balance - b, 0.6 ether, 10);
        vm.prank(alice);
        assertEq(t.claim(), 0);
        vm.prank(creator);
        assertEq(hook.claimCreator(), 0.4 ether);
        _solvent(t, [alice, bob, creator]);
    }

    function test_quoteMatchesExecution() public {
        QifeiToken t = _launch(300, 5000, 0);
        uint256 q = pad.quote(address(t), true, 3 ether);
        assertEq(q, _buy(alice, t, 3 ether));
        uint256 q2 = pad.quote(address(t), false, t.balanceOf(alice));
        assertEq(q2, _sellAll(alice, t));
    }

    function test_firstBuyIsAtomic() public {
        QifeiToken t = _launch(0, 0, 1 ether);
        assertGt(t.balanceOf(creator), 0);
    }

    function test_allSwapShapesPayTheFee() public {
        QifeiToken t = _launch(400, 10_000, 0); // 5% total
        RawRouter r = new RawRouter{value: 100 ether}(pm);
        PoolKey memory k = pad.poolKey(address(t));
        uint160 lo = TickMath.MIN_SQRT_PRICE + 1;
        uint160 hi = TickMath.MAX_SQRT_PRICE - 1;
        uint256 c0;
        BalanceDelta d = r.swap(k, true, -1 ether, lo); // exact OKB in
        assertEq(d.amount0(), -1 ether);
        assertEq(pm.balanceOf(address(hook), 0) - c0, 0.05 ether);
        c0 = pm.balanceOf(address(hook), 0);
        d = r.swap(k, true, 1_000_000e18, lo); // exact tokens out
        assertEq(d.amount1(), 1_000_000e18);
        assertApproxEqAbs(pm.balanceOf(address(hook), 0) - c0, uint128(-d.amount0()) * 5 / 100, 2);
        c0 = pm.balanceOf(address(hook), 0);
        d = r.swap(k, false, -1_000_000e18, hi); // exact tokens in
        assertApproxEqAbs(pm.balanceOf(address(hook), 0) - c0, uint256(uint128(d.amount0())) * 5 / 95, 2);
        c0 = pm.balanceOf(address(hook), 0);
        d = r.swap(k, false, 0.1 ether, hi); // exact OKB out
        assertEq(d.amount0(), 0.1 ether);
        assertApproxEqAbs(pm.balanceOf(address(hook), 0) - c0, uint256(0.1 ether) * 5 / 95, 2);
    }

    function test_partialFillReverts() public {
        QifeiToken t = _launch(0, 0, 0);
        RawRouter r = new RawRouter{value: 100 ether}(pm);
        PoolKey memory k = pad.poolKey(address(t));
        vm.expectRevert();
        r.swap(k, true, -50 ether, TickMath.getSqrtPriceAtTick(174_000));
    }

    function test_outsidersCannotTouchPoolOrHook() public {
        QifeiToken t = _launch(0, 0, 0);
        RawRouter r = new RawRouter{value: 1 ether}(pm);
        PoolKey memory k = pad.poolKey(address(t));
        vm.expectRevert();
        r.addLiq(k);
        k.tickSpacing = 60;
        vm.expectRevert();
        pm.initialize(k, 1 << 96);
        vm.expectRevert(QifeiHook.AlreadySet.selector);
        hook.wire(alice, alice);
        vm.expectRevert(QifeiHook.OnlyToken.selector);
        hook.payReward(alice, 1);
        vm.expectRevert(QifeiToken.OnlyHook.selector);
        t.notifyReward(1);
        vm.expectRevert(QifeiHook.OnlyPoolManager.selector);
        hook.unlockCallback(abi.encode(alice, 1));
        vm.expectRevert(Launchpad.OnlyPoolManager.selector);
        pad.unlockCallback(abi.encode(Launchpad.Action.Sell, address(t), alice, 1));
        vm.expectRevert(Launchpad.UnknownToken.selector);
        pad.buy{value: 1}(address(this), alice, 0, block.timestamp);
    }

    function test_slippageAndDeadline() public {
        QifeiToken t = _launch(0, 0, 0);
        uint256 q = pad.quote(address(t), true, 1 ether);
        vm.expectRevert(Launchpad.Slippage.selector);
        pad.buy{value: 1 ether}(address(t), alice, q + 1, block.timestamp);
        vm.warp(100);
        vm.expectRevert(Launchpad.Expired.selector);
        pad.buy{value: 1 ether}(address(t), alice, 0, 99);
    }

    function test_flywheel() public {
        QifeiToken main = _launch(0, 0, 5 ether);
        QifeiToken other = _launch(0, 0, 0);
        _buy(alice, other, 100 ether);
        fly.setMainToken(address(main));
        vm.expectRevert(Flywheel.AlreadySet.selector);
        fly.setMainToken(address(other));
        uint256 pot = fly.pending();
        assertEq(pot, 1.05 ether);
        vm.prank(alice);
        vm.expectRevert(Flywheel.NotKeeper.selector);
        fly.execute(0);
        uint256 dead0 = main.balanceOf(main.DEAD());
        fly.execute(1);
        assertEq(main.balanceOf(main.DEAD()) - dead0, fly.totalBurned());
        assertEq(treasury.balance, 0.21 ether);
        assertApproxEqAbs(main.claimable(creator), 0.315 ether, 10);
        assertEq(address(fly).balance, 0);
    }

    function testFuzz_solventThroughRandomTrading(uint256 seed, uint16 tax, uint16 share) public {
        QifeiToken t = _launch(tax % 501, share % 10_001, 0);
        address[3] memory who = [alice, bob, creator];
        for (uint256 i; i < 24; ++i) {
            seed = uint256(keccak256(abi.encode(seed)));
            address w = who[seed % 3];
            uint256 op = (seed >> 8) % 4;
            if (op < 2) {
                _buy(w, t, bound(seed >> 16, 1, 20 ether));
            } else if (t.balanceOf(w) > 0) {
                if (op == 2) _sellAll(w, t);
                else {
                    uint256 amt = t.balanceOf(w) / 2;
                    vm.startPrank(w);
                    t.transfer(who[(seed >> 32) % 3], amt);
                    t.claim();
                    vm.stopPrank();
                }
            }
            _solvent(t, who);
        }
        for (uint256 i; i < 3; ++i) {
            vm.prank(who[i]);
            t.claim();
        }
        hook.sweepProtocol();
    }
}
