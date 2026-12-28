// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {QuantumGuard, IMLDSA} from "../src/QuantumGuard.sol";

/// Stand-in: a "signature" is keccak256(key, digest). The real ML-DSA-65 verifier is NOT exercised here.
contract FakeMLDSA {
    function verify(bytes calldata key, bytes32 d, bytes calldata sig) external pure returns (bytes4) {
        return keccak256(sig) == keccak256(abi.encode(keccak256(key), d)) ? this.verify.selector : bytes4(0xffffffff);
    }
}

contract Target {
    uint256 public x;

    function set(uint256 v) external {
        x = v;
    }
}

contract GuardTest is Test {
    QuantumGuard g;
    Target t;
    address w = makeAddr("wallet");
    bytes key = "quantum key";

    function setUp() public {
        g = new QuantumGuard(IMLDSA(address(new FakeMLDSA())), w, keccak256(key));
        t = new Target();
    }

    function _sig(bytes32 d) internal view returns (bytes memory) {
        return abi.encode(keccak256(key), d);
    }

    function test_needsBothKeys_andNoReplay() public {
        bytes memory data = abi.encodeCall(Target.set, (7));
        bytes memory s = _sig(g.digest(0, address(t), data));
        vm.expectRevert(QuantumGuard.Unauthorized.selector);
        g.execute(address(t), data, key, s);
        vm.startPrank(w);
        vm.expectRevert(QuantumGuard.BadSignature.selector);
        g.execute(address(t), data, key, "");
        vm.expectRevert(QuantumGuard.BadKey.selector);
        g.execute(address(t), data, "other", s);
        vm.expectRevert(QuantumGuard.BadSignature.selector);
        g.execute(address(t), abi.encodeCall(Target.set, (8)), key, s);
        g.execute(address(t), data, key, s);
        assertEq(t.x(), 7);
        vm.expectRevert(QuantumGuard.BadSignature.selector);
        g.execute(address(t), data, key, s);
        vm.stopPrank();
    }

    function test_stolenWalletIsStopped() public {
        vm.prank(w);
        g.requestRecovery(keccak256("thief"));
        vm.warp(block.timestamp + 13 days);
        vm.prank(w);
        vm.expectRevert(QuantumGuard.NotReady.selector);
        g.finishRecovery();
        address fresh = makeAddr("fresh");
        bytes32 d = keccak256(abi.encode("QIFEI_REJECT_V1", block.chainid, address(g), g.nonce(), fresh));
        g.rejectRecovery(fresh, key, _sig(d));
        assertEq(g.wallet(), fresh);
        vm.warp(block.timestamp + 30 days);
        vm.prank(fresh);
        vm.expectRevert(QuantumGuard.NotReady.selector);
        g.finishRecovery();
    }

    function test_lostQuantumKeyCanBeReplaced() public {
        vm.startPrank(w);
        g.requestRecovery(keccak256("new"));
        vm.warp(block.timestamp + 14 days);
        g.finishRecovery();
        assertEq(g.keyHash(), keccak256("new"));
    }
}
