// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {QifeiTest, PoolManager} from "./Qifei.t.sol";

/// Runs every test again on a copy of X Layer, against the live Uniswap v4 PoolManager.
/// XLAYER_FORK=https://rpc.xlayer.tech forge test --match-contract XLayerForkTest
contract XLayerForkTest is QifeiTest {
    function setUp() public override {
        string memory url = vm.envOr("XLAYER_FORK", string(""));
        if (bytes(url).length == 0) {
            vm.skip(true);
            return;
        }
        vm.createSelectFork(url);
        assertEq(block.chainid, 196);
        super.setUp();
    }

    function _poolManager() internal view override returns (PoolManager live) {
        live = PoolManager(0x360E68faCcca8cA495c1B759Fd9EEe466db9FB32);
        assertGt(address(live).code.length, 0);
    }
}
