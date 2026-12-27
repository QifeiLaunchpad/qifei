// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console} from "forge-std/Script.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {PoolManager} from "@uniswap/v4-core/src/PoolManager.sol";
import {QifeiHook} from "../src/QifeiHook.sol";
import {Launchpad} from "../src/Launchpad.sol";
import {Flywheel} from "../src/Flywheel.sol";

/// Deploys everything. On X Layer it uses the official Uniswap v4 PoolManager;
/// on a local chain (31337) it deploys its own.
/// OWNER receives Launchpad and Flywheel, so the deploying wallet can be a throwaway that only pays gas.
contract Deploy is Script {
    address constant XLAYER_PM = 0x360E68faCcca8cA495c1B759Fd9EEe466db9FB32;
    uint160 constant FLAGS = uint160((1 << 13) | (1 << 11) | (1 << 7) | (1 << 6) | (1 << 3) | (1 << 2));

    function run() external {
        address deployer = msg.sender;
        address owner = vm.envOr("OWNER", deployer);
        address treasury = vm.envOr("TREASURY", owner);
        uint256 startBlock = block.number;
        vm.startBroadcast();
        IPoolManager pm;
        if (block.chainid == 196) pm = IPoolManager(XLAYER_PM);
        else if (block.chainid == 31337) pm = new PoolManager(deployer);
        else revert("unsupported chain");
        require(address(pm).code.length > 0, "PoolManager missing");

        bytes32 initHash = keccak256(abi.encodePacked(type(QifeiHook).creationCode, abi.encode(pm, deployer)));
        bytes32 salt;
        for (uint256 i;; ++i) {
            address a = vm.computeCreate2Address(bytes32(i), initHash);
            if (uint160(a) & 0x3FFF == FLAGS && a.code.length == 0) {
                salt = bytes32(i);
                break;
            }
        }
        QifeiHook hook = new QifeiHook{salt: salt}(pm, deployer);
        Launchpad pad = new Launchpad(pm, hook, owner);
        Flywheel fly = new Flywheel(pad, hook, owner, treasury);
        hook.wire(address(pad), address(fly));
        vm.stopBroadcast();

        string memory j = "d";
        vm.serializeUint(j, "chainId", block.chainid);
        vm.serializeUint(j, "startBlock", startBlock);
        vm.serializeAddress(j, "poolManager", address(pm));
        vm.serializeAddress(j, "hook", address(hook));
        vm.serializeAddress(j, "launchpad", address(pad));
        string memory out = vm.serializeAddress(j, "flywheel", address(fly));
        vm.writeJson(out, string.concat("deployments/", vm.toString(block.chainid), ".json"));
        console.log(out);
    }
}
